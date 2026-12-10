"""Offline timing of POST /brain/think with a fake model and a slow telemetry stub.

    python -m scripts.perf.brain_timing --runs 10 --concurrency 5 --out perf/brain.json

Run from services/intel-engine. No network: the model, retriever and prompts are
fakes, and the ingest is a loopback server that answers after --ingest-delay.

--real is owner-only: it times the real model and the real retriever, so it
spends model tokens and reads the knowledge base. It reads AI_GATEWAY_API_KEY,
VOYAGE_API_KEY and DATABASE_URL from the environment at run time and refuses to
start when any is missing; the placeholders below are never used in this mode.
The telemetry ingest stays the loopback stub, so nothing is posted to analytics.

Timing is taken inside the brain's event generator. httpx's ASGITransport hands
back the response only after the app finishes, so the client alone could not see
the first event.
"""

import argparse
import asyncio
import json
import os
import statistics
import sys
import time
from pathlib import Path

REAL_ENV = ("AI_GATEWAY_API_KEY", "VOYAGE_API_KEY", "DATABASE_URL")


def missing_real_env(environ) -> list[str]:
    """Names of the variables --real needs that are unset or blank."""
    return [name for name in REAL_ENV if not (environ.get(name) or "").strip()]


# Importing the app builds engines without connecting; same placeholders as tests.
# --real must see the owner's own values, so it gets no placeholders.
if "--real" not in sys.argv:
    os.environ.setdefault("DATABASE_URL", "postgresql://test@127.0.0.1:1/test")
    os.environ.setdefault("AI_GATEWAY_API_KEY", "test-key")
    os.environ.setdefault("VOYAGE_API_KEY", "test-key")
os.environ.setdefault("ENGINE_ENV", "development")

import httpx  # noqa: E402

from scripts.perf.fakes import FAKE_DOCS, install_fakes, start_slow_ingest  # noqa: E402

QUERY = "what do you build?"


def percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    rank = (len(ordered) - 1) * pct
    low = int(rank)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (rank - low)


def summarize(values: list[float | None]) -> dict:
    nums = [v for v in values if v is not None]
    if not nums:
        return {"median": None, "p95": None}
    return {"median": round(statistics.median(nums), 1), "p95": round(percentile(nums, 0.95), 1)}


def pg_connections() -> int | None:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        return None
    try:
        import psycopg

        with psycopg.connect(url, connect_timeout=3) as conn:
            row = conn.execute(
                "select count(*) from pg_stat_activity where datname = current_database()"
            ).fetchone()
            return int(row[0])
    except Exception:
        return None


def digest(marks: list, started: float, total_ms: float) -> dict:
    def ms(t: float) -> float:
        return (t - started) * 1000

    first_event = ms(marks[0][2]) if marks else None
    first_token = next((ms(t) for ev, _d, t in marks if ev == "token"), None)
    final = next((ms(t) for ev, _d, t in marks if ev == "final_response"), None)
    starts = [(d, t) for ev, d, t in marks if ev == "node_start"]
    per_node: dict[str, float] = {}
    for i, (label, t) in enumerate(starts):
        end = starts[i + 1][1] if i + 1 < len(starts) else next(
            (tt for ev, _d, tt in marks if ev == "final_response"), t
        )
        per_node[label] = round((end - t) * 1000, 1)
    return {
        "first_event_ms": round(first_event, 1) if first_event is not None else None,
        "first_token_ms": round(first_token, 1) if first_token is not None else None,
        "final_response_ms": round(final, 1) if final is not None else None,
        "total_ms": round(total_ms, 1),
        "per_node_ms": per_node,
    }


async def main(args: argparse.Namespace) -> dict:
    from app.core import brain as brain_module
    from main import app

    brain, retriever, rl_agent = brain_module.brain, brain_module.retriever, brain_module.rl_agent
    ingest_url, stop_ingest = start_slow_ingest(args.ingest_delay)
    rl_agent.ingest_url = ingest_url
    if not args.real:
        docs = [{**d, "distance": 0.90 + i / 100} for i, d in enumerate(FAKE_DOCS)] if args.far_docs else None
        install_fakes(brain, retriever, delay_s=args.model_delay, docs=docs)
    brain._compiled_graph = None

    # Wrap the generator so each event is stamped when the brain yields it.
    # One list per request, appended to `sinks` as the request starts.
    original = brain.process_query
    sinks: list[list] = []

    async def timed(query, session_id=None, temperature=None, stated_purpose=None, **reaction_fields):
        sink: list = []
        sinks.append(sink)
        async for event in original(query, session_id, temperature, stated_purpose, **reaction_fields):
            sink.append((event["event"], event["data"], time.perf_counter()))
            yield event

    brain.process_query = timed

    transport = httpx.ASGITransport(app=app)
    runs: list[dict] = []
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://engine") as client:

            async def request() -> dict:
                started = time.perf_counter()
                response = await client.post("/brain/think", json={"query": QUERY})
                total_ms = (time.perf_counter() - started) * 1000
                response.raise_for_status()
                sink = sinks[-1] if sinks else []
                return digest(sink, started, total_ms)

            # Unrecorded warm-up: first call pays lazy imports and graph compile.
            sinks.clear()
            await request()

            for _ in range(args.runs):
                sinks.clear()
                runs.append(await request())

            # Parallel batch: only the wall time of the whole batch is recorded.
            sinks.clear()
            batch_start = time.perf_counter()
            responses = await asyncio.gather(
                *[client.post("/brain/think", json={"query": QUERY}) for _ in range(args.concurrency)]
            )
            concurrent_total_ms = (time.perf_counter() - batch_start) * 1000
            for r in responses:
                r.raise_for_status()
    finally:
        brain.process_query = original
        stop_ingest()

    result = {
        "real": args.real,
        "model_delay_s": None if args.real else args.model_delay,
        "ingest_delay_s": args.ingest_delay,
        "runs": runs,
        "first_event_ms": summarize([r["first_event_ms"] for r in runs]),
        "first_token_ms": summarize([r["first_token_ms"] for r in runs]),
        "final_response_ms": summarize([r["final_response_ms"] for r in runs]),
        "total_ms": summarize([r["total_ms"] for r in runs]),
        "concurrency": args.concurrency,
        "concurrent_total_ms": round(concurrent_total_ms, 1),
        "pg_connections": pg_connections(),
    }
    return result


def print_table(result: dict) -> None:
    model = "REAL model" if result["real"] else f"fake model {result['model_delay_s']} s per call"
    print(
        f"{model}, "
        f"ingest stub {result['ingest_delay_s']} s, {len(result['runs'])} runs"
    )
    print(f"{'metric':<22}{'median ms':>12}{'p95 ms':>12}")
    for key in ("first_event_ms", "first_token_ms", "final_response_ms", "total_ms"):
        s = result[key]
        med = "null" if s["median"] is None else f"{s['median']:.1f}"
        p95 = "null" if s["p95"] is None else f"{s['p95']:.1f}"
        print(f"{key:<22}{med:>12}{p95:>12}")
    print(f"concurrent_total_ms   {result['concurrent_total_ms']:.1f}  (batch of {result['concurrency']})")
    print(f"pg_connections        {result['pg_connections']}")
    nodes = result["runs"][-1]["per_node_ms"]
    print("per_node_ms (last run): " + ", ".join(f"{k}={v}" for k, v in nodes.items()))


def parse() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--runs", type=int, default=10)
    p.add_argument("--concurrency", type=int, default=5)
    p.add_argument("--model-delay", type=float, default=0.2)
    p.add_argument("--ingest-delay", type=float, default=0.3)
    p.add_argument("--out", default="perf/brain.json")
    p.add_argument("--far-docs", action="store_true", help="fake docs all beyond the closeness cutoff, so the retry runs")
    p.add_argument("--real", action="store_true", help="owner-only: time the real model and retriever")
    return p.parse_args()


if __name__ == "__main__":
    args = parse()
    if args.real:
        missing = missing_real_env(os.environ)
        if missing:
            sys.exit(f"--real needs {', '.join(missing)} in the environment; nothing was run")
    result = asyncio.run(main(args))
    print_table(result)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2))
    print(f"wrote {out}")

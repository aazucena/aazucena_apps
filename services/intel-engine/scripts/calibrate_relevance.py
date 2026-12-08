"""Turn the best distances in retrieval_vectors.json into the relevance floor's cutoff.

Answerable questions should land at or under `close_distance`; unanswerable ones above it.
When the two groups overlap, the cutoff is the largest answerable distance, so no answered
question ever reads as "nothing close".

    python scripts/calibrate_relevance.py [--fixture PATH] [--out PATH]
"""
import argparse
import json
import sys
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parents[1]
FIXTURES = ENGINE_DIR / "tests" / "fixtures"
FIXTURE = FIXTURES / "retrieval_vectors.json"
OUTPUT = FIXTURES / "relevance_calibration.json"


def calibrate(best: dict) -> dict:
    positive_max = max(best["positive"].values())
    negative_min = min(best["negative"].values())
    separated = positive_max < negative_min
    close = (positive_max + negative_min) / 2 if separated else positive_max
    return {
        "close_distance": round(close, 3),
        "positive_max": round(positive_max, 3),
        "negative_min": round(negative_min, 3),
        "separated": separated,
    }


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--fixture", type=Path, default=FIXTURE)
    parser.add_argument("--out", type=Path, default=OUTPUT)
    args = parser.parse_args(argv)
    if not args.fixture.exists():
        print("retrieval_vectors.json not built yet: run scripts/build_retrieval_vectors.py first.", file=sys.stderr)
        return 2
    result = calibrate(json.loads(args.fixture.read_text())["best_distance"])
    args.out.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

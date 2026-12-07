import socket
import time

import pytest

from scripts.perf.fakes import start_slow_ingest


@pytest.fixture
def agent():
    from app.core.rl_agent import RLAgent

    return RLAgent()


async def test_send_step_returns_before_ingest_answers(agent):
    url, stop = start_slow_ingest(1.0)
    agent.ingest_url = url
    try:
        started = time.perf_counter()
        agent._send_step("traj_1", 0, {"pos": [0, 0]}, "MOVE_RIGHT", 0.5, "sess_1", observation="obs")
        elapsed_ms = (time.perf_counter() - started) * 1000
        assert elapsed_ms < 50

        await agent.drain()
        assert len(stop.received) == 1
        body = stop.received[0]
        assert body["type"] == "ai_trajectory"
        assert body["trajectory_id"] == "traj_1"
        assert body["step_index"] == 0
        assert body["state"] == {"pos": [0, 0]}
        assert body["observation"] == "obs"
        assert body["action"] == "MOVE_RIGHT"
        assert body["reward"] == 0.5
        assert body["sessionId"] == "sess_1"
        assert body["metadata"] == {"agent_version": "1.0.0", "env": "Intel-Brain-Logic", "raw_observation": 3}
    finally:
        await agent.aclose()
        stop()


async def test_ingest_down_never_raises(agent):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    agent.ingest_url = f"http://127.0.0.1:{port}/api/ingest"
    agent._send_ai_event("m", "agent", 1, 2, 3, "sess_1", "trace_1")
    agent._send_step("traj_1", 0, {}, "A", 0.1, "sess_1", observation="o")
    await agent.drain()
    await agent.aclose()


def _capture_server():
    """Loopback server that records path, x-secret-key header and JSON body of each POST."""
    import json
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    seen = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            seen.append((self.path, self.headers.get("x-secret-key"), json.loads(raw)))
            self.send_response(200)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def stop():
        server.shutdown()
        server.server_close()

    return f"http://127.0.0.1:{server.server_address[1]}", seen, stop


async def test_requests_carry_path_header_and_body(agent):
    base, seen, stop = _capture_server()
    agent.ingest_url = f"{base}/api/ingest"
    agent.secret_key = "S3CRET"
    try:
        agent._send_ai_event("model-x", "intent_classifier", 11, 22, 33, "sess_1", "trace_1")
        agent._send_step("traj_1", 2, {"a": 1}, "ACT", 0.5, "sess_1", observation="obs")
        await agent.drain()
    finally:
        await agent.aclose()
        stop()
    by_type = {body["type"]: (path, key, body) for path, key, body in seen}
    assert set(by_type) == {"ai_event", "ai_trajectory"}
    path, key, body = by_type["ai_event"]
    assert (path, key) == ("/api/ingest", "S3CRET")
    assert body == {
        "type": "ai_event",
        "model": "model-x",
        "agent_name": "intent_classifier",
        "input_tokens": 11,
        "output_tokens": 22,
        "latency_ms": 33,
        "trace_id": "trace_1",
        "sessionId": "sess_1",
        "form_type": "brain_query",
    }
    path, key, body = by_type["ai_trajectory"]
    assert (path, key) == ("/api/ingest", "S3CRET")
    assert body == {
        "type": "ai_trajectory",
        "trajectory_id": "traj_1",
        "step_index": 2,
        "state": {"a": 1},
        "observation": "obs",
        "action": "ACT",
        "reward": 0.5,
        "sessionId": "sess_1",
        "metadata": {"agent_version": "1.0.0", "env": "Intel-Brain-Logic", "raw_observation": 3},
    }


def test_no_running_loop_sends_one_post_from_a_thread(agent):
    base, seen, stop = _capture_server()
    agent.ingest_url = f"{base}/api/ingest"
    agent.secret_key = "S3CRET"
    try:
        agent._send_step("traj_1", 0, {}, "ACT", 0.1, "sess_1", observation="o")
        deadline = time.time() + 5
        while not seen and time.time() < deadline:
            time.sleep(0.01)
    finally:
        stop()
    assert len(seen) == 1
    assert seen[0][0] == "/api/ingest"
    assert seen[0][1] == "S3CRET"
    assert seen[0][2]["trajectory_id"] == "traj_1"


async def test_drain_waits_for_sends_started_by_pending_tasks(agent):
    """A truth check still running at shutdown sends its step when it ends; drain must wait for it."""
    import asyncio

    base, seen, stop = _capture_server()
    agent.ingest_url = f"{base}/api/ingest"

    async def truth_check():
        await asyncio.sleep(0.05)
        agent._send_step("traj_1", 4, {"is_valid": True}, "VALIDATE_OUTPUT", 1.0, "sess_1", observation="o")

    task = asyncio.get_running_loop().create_task(truth_check())
    agent._pending.add(task)
    task.add_done_callback(agent._pending.discard)
    try:
        await agent.drain(timeout_s=2.0)
    finally:
        await agent.aclose()
        stop()
    assert [body["action"] for _, _, body in seen] == ["VALIDATE_OUTPUT"]
    assert not agent._pending

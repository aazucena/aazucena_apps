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

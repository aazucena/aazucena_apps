import asyncio

import pytest

import app.core.telemetry as telemetry_module


class Recorder:
    def __init__(self):
        self.calls = []

    def __call__(self, url, json=None, headers=None, timeout=None):
        self.calls.append({"url": url, "json": json, "headers": headers or {}})


def test_inference_telemetry_sends_the_bridge_secret(monkeypatch):
    monkeypatch.setenv("INTEL_BRIDGE_URL", "http://bridge")
    monkeypatch.setenv("INTEL_BRIDGE_SECRET", "s3cret")
    post = Recorder()
    monkeypatch.setattr(telemetry_module.requests, "post", post)
    telemetry_module.IntelTelemetry().pulse_inference("rin", "claude", 10, 20, 300)
    assert post.calls[0]["url"] == "http://bridge/pulse/ai"
    assert post.calls[0]["headers"]["X-Bridge-Secret"] == "s3cret"


def test_heartbeat_interval_defaults_to_300(monkeypatch):
    import main

    monkeypatch.delenv("HEARTBEAT_INTERVAL", raising=False)
    monkeypatch.setattr(main, "INTEL_BRIDGE_URL", "")
    sleeps = []

    async def fake_sleep(seconds):
        sleeps.append(seconds)
        raise asyncio.CancelledError

    monkeypatch.setattr(main.asyncio, "sleep", fake_sleep)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(main.start_heartbeat())
    assert sleeps == [300]

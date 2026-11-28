import asyncio
import logging

import httpx

from forwarder import Forwarder


def make(handler, url="http://ingest/api/ingest"):
    return Forwarder(httpx.AsyncClient(transport=httpx.MockTransport(handler)), url, "k")


def send(forwarder, payload=None):
    return asyncio.run(forwarder.forward(payload or {"type": "system_integrity", "service": "cms"}))


def test_2xx_counts_as_forwarded():
    f = make(lambda r: httpx.Response(200))
    assert send(f) is True
    assert (f.forwarded, f.failed) == (1, 0)
    assert f.last_ok_at is not None


def test_401_counts_as_failed_and_logs_the_status(caplog):
    f = make(lambda r: httpx.Response(401))
    with caplog.at_level(logging.WARNING, logger="intel_bridge"):
        assert send(f) is False
    assert (f.forwarded, f.failed) == (0, 1)
    assert "401" in caplog.text


def test_500_counts_as_failed():
    f = make(lambda r: httpx.Response(500))
    assert send(f) is False and f.failed == 1


def test_connection_error_counts_as_failed(caplog):
    def handler(request):
        raise httpx.ConnectError("refused", request=request)
    f = make(handler)
    with caplog.at_level(logging.WARNING, logger="intel_bridge"):
        assert send(f) is False
    assert f.failed == 1 and "refused" in caplog.text


def test_sends_the_ingest_secret_header_and_json():
    seen = {}

    def handler(request):
        seen["secret"] = request.headers.get("x-secret-key")
        seen["body"] = request.content
        return httpx.Response(200)

    send(make(handler), {"service": "cms"})
    assert seen["secret"] == "k"
    assert b'"service"' in seen["body"]


def test_empty_url_is_not_counted():
    f = make(lambda r: httpx.Response(200), url="")
    assert send(f) is False
    assert (f.forwarded, f.failed) == (0, 0)

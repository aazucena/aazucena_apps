import httpx
import pytest

from app.services.strapi_source import StrapiSyncError, fetch_export

ENTRY = {
    "source_type": "project",
    "key": "alpha",
    "document_id": "d1",
    "title": "Alpha",
    "url": "/projects/alpha",
    "text": "About alpha.",
    "updated_at": "2026-11-01T00:00:00Z",
}


def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_fetch_sends_the_key_and_returns_entries():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["key"] = request.headers.get("x-api-key")
        return httpx.Response(200, json={"entries": [ENTRY]})

    async with _client(handler) as http:
        entries = await fetch_export("https://site.test/", "secret", http)
    assert entries == [ENTRY]
    assert seen == {"url": "https://site.test/api/knowledge-export.json", "key": "secret"}


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(401, json={"error": "no"}),
        httpx.Response(503, json={"error": "no key"}),
        httpx.Response(200, text="not json"),
        httpx.Response(200, json=[ENTRY]),
        httpx.Response(200, json={"entries": "x"}),
        httpx.Response(200, json={"entries": [{"title": "no type"}]}),
        httpx.Response(200, json={"entries": [{**ENTRY, "source_type": "secret"}]}),
        httpx.Response(200, json={"entries": []}),
    ],
)
async def test_fetch_refuses_401_bad_shape_and_zero_entries(response):
    async with _client(lambda request: response) as http:
        with pytest.raises(StrapiSyncError):
            await fetch_export("https://site.test", "secret", http)


@pytest.mark.parametrize(
    "url",
    ["http://aazucena.com", "http://localhost.evil.test", "ftp://aazucena.com", "aazucena.com"],
)
async def test_sync_refuses_a_portfolio_url_without_https(monkeypatch, url):
    """The engine sends its API key to PORTFOLIO_URL, so plain http is only for a local site."""
    from app.services.strapi_source import index_strapi

    monkeypatch.setenv("PORTFOLIO_URL", url)
    monkeypatch.setenv("INTEL_ENGINE_API_KEY", "sekrit-key")
    sent = []
    async with _client(lambda request: sent.append(request) or httpx.Response(401)) as http:
        with pytest.raises(StrapiSyncError, match="PORTFOLIO_URL") as error:
            await index_strapi(http=http)
    assert "sekrit-key" not in str(error.value)
    assert sent == []


@pytest.mark.parametrize("url", ["http://localhost:4321", "http://127.0.0.1:4321", "https://aazucena.com"])
async def test_sync_allows_https_and_a_local_http_site(monkeypatch, url):
    from app.services.strapi_source import index_strapi

    monkeypatch.setenv("PORTFOLIO_URL", url)
    monkeypatch.setenv("INTEL_ENGINE_API_KEY", "sekrit-key")
    sent = []
    async with _client(lambda request: sent.append(request) or httpx.Response(401)) as http:
        with pytest.raises(StrapiSyncError, match="HTTP 401"):
            await index_strapi(http=http)
    assert len(sent) == 1

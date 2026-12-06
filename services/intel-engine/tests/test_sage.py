import asyncio
from types import SimpleNamespace

import app.services.sage as sage_module
from app.services.sage import Sage


class FakeClient:
    def __init__(self, rows):
        self.rows = rows
        self.queries = []

    def query(self, sql):
        self.queries.append(sql)
        return SimpleNamespace(result_rows=self.rows)


def run_summary(monkeypatch, rows):
    client = FakeClient(rows)
    monkeypatch.setattr(sage_module.ch_core, "get_analytics_client", lambda: client)
    return asyncio.run(Sage().get_traffic_summary()), client


def test_traffic_summary_reads_first_party_telemetry(monkeypatch):
    summary, client = run_summary(monkeypatch, [(12, 40)])
    assert summary == "Traffic (24h): 12 visits, 40 page views."
    sql = client.queries[0]
    assert "analytics.telemetry_events" in sql
    assert "event = 'PageView'" in sql
    assert "plausible" not in sql.lower()


def test_traffic_summary_with_no_page_views(monkeypatch):
    summary, _ = run_summary(monkeypatch, [(0, 0)])
    assert summary == "No traffic data recorded in the last 24 hours."


def test_traffic_failure_returns_a_plain_message_and_logs_the_error(monkeypatch, capsys):
    def boom():
        raise RuntimeError("secret-host-7 refused the connection")

    monkeypatch.setattr(sage_module.ch_core, "get_analytics_client", boom)
    summary = asyncio.run(Sage().get_traffic_summary())
    assert summary == "Traffic data unavailable."
    assert "secret-host-7" not in summary
    assert "secret-host-7" in capsys.readouterr().out


def test_health_question_gets_no_service_names_or_latency(monkeypatch):
    client = FakeClient([("clickhouse", "UP", 12.5)])
    monkeypatch.setattr(sage_module.ch_core, "get_analytics_client", lambda: client)
    sage = Sage()
    assert not sage.is_relevant("what is the system health and latency?")
    out = asyncio.run(sage.discover_knowledge("what is the system health and latency?"))
    assert "clickhouse" not in out
    assert "latency" not in out.lower()
    assert client.queries == []


def test_traffic_question_returns_the_aggregate(monkeypatch):
    client = FakeClient([(12, 40)])
    monkeypatch.setattr(sage_module.ch_core, "get_analytics_client", lambda: client)
    out = asyncio.run(Sage().discover_knowledge("how many visitors?"))
    assert "[KNOWLEDGE_SOURCE]: Telemetry Sage" in out
    assert "Traffic (24h): 12 visits, 40 page views." in out
    assert all("system_integrity" not in q for q in client.queries)

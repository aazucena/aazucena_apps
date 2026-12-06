import asyncio
from types import SimpleNamespace

import pytest

import app.services.fiscal as fiscal_module
from app.services.fiscal import FiscalAuditor, fiscal

HEADER = "\n---\n[KNOWLEDGE_SOURCE]: Fiscal Auditor (Spend Intelligence)\n"


class FakeClient:
    def __init__(self, rows):
        self.rows = rows

    def query(self, sql):
        return SimpleNamespace(result_rows=self.rows)


def use_rows(monkeypatch, rows):
    monkeypatch.setattr(fiscal_module.ch_core, "get_analytics_client", lambda: FakeClient(rows))


@pytest.mark.parametrize("keyword", FiscalAuditor().KEYWORDS)
def test_each_keyword_is_relevant_in_any_case(keyword):
    assert fiscal.is_relevant(f"What is the {keyword.upper()}?")


def test_unrelated_query_is_not_relevant():
    assert not fiscal.is_relevant("what music do you like")


def test_rows_give_formatted_spend_tokens_and_savings(monkeypatch):
    use_rows(monkeypatch, [(0.5, 1200000, 11.5)])
    out = asyncio.run(fiscal.discover_knowledge("cost"))
    assert out.startswith(HEADER)
    assert "$0.5000" in out
    assert "1,200,000" in out
    assert "$11.5000" in out


def test_no_rows_gives_the_no_telemetry_text(monkeypatch):
    use_rows(monkeypatch, [])
    out = asyncio.run(fiscal.discover_knowledge("cost"))
    assert "No fiscal telemetry recorded in the last 7 days." in out


def test_client_exception_is_reported_not_raised(monkeypatch):
    def boom():
        raise RuntimeError("clickhouse down")

    monkeypatch.setattr(fiscal_module.ch_core, "get_analytics_client", boom)
    out = asyncio.run(fiscal.discover_knowledge("cost"))
    assert "Error fetching fiscal data: clickhouse down" in out


def test_savings_line_predates_the_gateway(monkeypatch):
    # FINDING: savings compare against GPT-4o at a fixed $10 per million tokens
    # and call it "local execution", which predates the gateway setup. The
    # brain tells visitors about savings that no longer exist.
    use_rows(monkeypatch, [(0.5, 1200000, 11.5)])
    out = asyncio.run(fiscal.get_spend_summary())
    assert "Local Execution Savings" in out
    assert "GPT-4o" in out

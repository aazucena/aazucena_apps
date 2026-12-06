import asyncio

import pytest

from app.services.navigator import navigator

KEYWORDS = ["route", "flow", "path", "connect", "architecture", "structure", "how does", "pipeline"]


@pytest.mark.parametrize("keyword", KEYWORDS)
def test_each_keyword_is_relevant_in_any_case(keyword):
    assert navigator.is_relevant(f"Explain the {keyword.upper()} please")


def test_unrelated_query_is_not_relevant():
    assert not navigator.is_relevant("what music do you like")


def test_telemetry_query_returns_the_telemetry_path():
    out = asyncio.run(navigator.discover_knowledge("show the telemetry flow"))
    assert "PIPELINE: TELEMETRY" in out
    assert "PATH: portfolio ➔ intel-bridge ➔ clickhouse ➔ analytics" in out


def test_query_without_a_pipeline_returns_the_fallback():
    out = asyncio.run(navigator.discover_knowledge("what music do you like"))
    assert out.startswith("NAVIGATOR_INFO: Monorepo uses a pnpm-workspace structure")
    assert "PIPELINE" not in out


def test_multi_word_pipeline_matches_on_either_word():
    out = asyncio.run(navigator.discover_knowledge("how does inference work"))
    assert "PIPELINE: AI_INFERENCE" in out


def test_ai_inference_path_is_stale():
    # FINDING: ai_inference still lists ollama (dropped), and deployments lists
    # github-actions while the repo uses CircleCI. The brain describes both.
    assert "ollama" in navigator.service_map["ai_inference"]
    assert "github-actions" in navigator.service_map["deployments"]


def test_matching_is_by_substring_not_by_word():
    # FINDING: keywords and pipeline words match as substrings, so unrelated
    # questions pull pipeline text (including the stale ollama path) into the
    # brain's context. "said" contains "ai"; "pathology" contains "path".
    # Word-boundary matching would fix both.
    out = asyncio.run(navigator.discover_knowledge("he said hello"))
    assert "PIPELINE: AI_INFERENCE" in out
    assert navigator.is_relevant("pathology")

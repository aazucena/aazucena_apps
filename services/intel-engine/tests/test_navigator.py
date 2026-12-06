import asyncio

import pytest

from app.services.navigator import navigator

KEYWORDS = navigator.KEYWORDS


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


def test_paths_name_the_current_stack():
    assert "ollama" not in navigator.service_map["ai_inference"]
    assert "github-actions" not in navigator.service_map["deployments"]
    assert "circleci" in navigator.service_map["deployments"]


def test_matching_is_by_whole_word():
    out = asyncio.run(navigator.discover_knowledge("he said hello"))
    assert "PIPELINE" not in out
    assert not navigator.is_relevant("pathology")


def test_inflected_questions_still_match():
    assert navigator.is_relevant("which paths connect the apps?")
    assert navigator.is_relevant("How does it work?")
    out = asyncio.run(navigator.discover_knowledge("how is it deployed?"))
    assert "PIPELINE: DEPLOYMENTS" in out


@pytest.mark.parametrize("word", ["workflow", "workflows", "router", "routers", "pathway", "pathways"])
def test_workflow_router_and_pathway_are_relevant(word):
    assert navigator.is_relevant(f"Tell me about the {word}")

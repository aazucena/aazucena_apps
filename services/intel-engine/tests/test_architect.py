import asyncio

import pytest

from app.services.architect import Architect, architect


@pytest.mark.parametrize("keyword", Architect().KEYWORDS)
def test_each_keyword_is_relevant_in_any_case(keyword):
    assert architect.is_relevant(f"Tell me about the {keyword.upper()}")


def test_unrelated_query_is_not_relevant():
    assert not architect.is_relevant("what music do you like")


def test_discover_knowledge_starts_with_its_header():
    out = asyncio.run(architect.discover_knowledge("stack"))
    assert out.startswith("\n---\n[KNOWLEDGE_SOURCE]: Project Architect")
    assert out.endswith("---\n")


def test_output_lists_apps_and_deployment_line():
    out = asyncio.run(architect.discover_knowledge("stack"))
    for app in ("PORTFOLIO", "ANALYTICS", "CMS"):
        assert f"  - {app}: " in out
    assert "**[DEPLOYMENT]**: Vercel (Frontend), Railway (Backend/CMS)" in out


def test_manifest_versions_are_stale():
    # FINDING: the manifest says Astro 5 and Next.js 15, while the repo is
    # Astro 7 and Next.js 16. The brain repeats the old versions to visitors.
    apps = architect.SYSTEM_MANIFEST["apps"]
    assert "Astro 5" in apps["portfolio"]
    assert "Next.js 15" in apps["analytics"]

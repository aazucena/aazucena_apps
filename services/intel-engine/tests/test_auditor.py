import asyncio

import pytest

from app.services.auditor import CodebaseAuditor, auditor


@pytest.mark.parametrize("keyword", CodebaseAuditor().KEYWORDS)
def test_each_keyword_is_relevant_in_any_case(keyword):
    assert auditor.is_relevant(f"Show me the {keyword.upper()}")


def test_unrelated_query_is_not_relevant():
    assert not auditor.is_relevant("what music do you like")


def test_tree_respects_max_depth(tmp_path):
    (tmp_path / "a" / "b" / "c").mkdir(parents=True)
    (tmp_path / "a" / "b" / "c" / "deep.txt").write_text("x")
    (tmp_path / "top.txt").write_text("x")
    tree = auditor._get_tree(str(tmp_path), max_depth=2)
    assert "📁 a/" in tree
    assert "📄 top.txt" in tree
    assert "📁 b/" not in tree
    assert "deep.txt" not in tree
    assert "📁 b/" in auditor._get_tree(str(tmp_path), max_depth=3)


def test_tree_shows_five_files_then_the_remainder(tmp_path):
    for i in range(8):
        (tmp_path / f"f{i}.txt").write_text("x")
    tree = auditor._get_tree(str(tmp_path))
    assert tree.count("📄") == 5
    assert "... (3 more files)" in tree


def test_missing_path_is_reported(tmp_path):
    missing = str(tmp_path / "nope")
    assert auditor._get_tree(missing) == f"Path {missing} not found."


def test_discover_knowledge_header_and_sections(monkeypatch, tmp_path):
    docs = tmp_path / "docs"
    src = tmp_path / "src"
    docs.mkdir()
    src.mkdir()
    (docs / "guide.md").write_text("x")
    (src / "secret_module.py").write_text("x")
    monkeypatch.setattr(auditor, "DOCS_PATH", str(docs))
    monkeypatch.setattr(auditor, "SRC_PATH", str(src))
    out = asyncio.run(auditor.discover_knowledge("codebase"))
    assert out.startswith("\n---\n[KNOWLEDGE_SOURCE]: Codebase Auditor")
    assert "📄 guide.md" in out
    # FINDING: the auditor lists the container's own source tree to the brain,
    # so file names from the engine's code reach the model's context.
    assert "**[INTELLIGENCE_CORE_SOURCE]**" in out
    assert "📄 secret_module.py" in out


def test_discover_knowledge_reports_missing_paths(monkeypatch, tmp_path):
    monkeypatch.setattr(auditor, "DOCS_PATH", str(tmp_path / "a"))
    monkeypatch.setattr(auditor, "SRC_PATH", str(tmp_path / "b"))
    out = asyncio.run(auditor.discover_knowledge("codebase"))
    assert f"Path {tmp_path / 'a'} not found." in out
    assert f"Path {tmp_path / 'b'} not found." in out

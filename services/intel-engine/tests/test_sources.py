import pytest

from app.services.sources import classify_visibility, doc_title, doc_url


@pytest.mark.parametrize(
    "path,expected",
    [
        ("docs/incidents/2026-08-02-x/README.md", "internal"),
        ("docs/audits/2026-11-13-accessibility.md", "internal"),
        ("SECURITY.md", "internal"),
        ("services/api/Security/notes.md", "internal"),
        ("docs/CONTEXT.md", "public"),
        ("services/clickhouse/README.md", "public"),
        ("docs/securityless.md", "public"),
        ("docs/SECURITY_CHECKLIST.md", "internal"),
        ("docs/security-notes.md", "internal"),
        ("docs/ecosystem/10-security-deployment.md", "internal"),
        ("docs/notes.security.md", "internal"),
        ("docs/insecurity.md", "public"),
    ],
)
def test_classify_visibility(path, expected):
    assert classify_visibility(path) == expected


def test_doc_url_points_at_main_on_github(monkeypatch):
    monkeypatch.setenv("GITHUB_REPO", "o/r")
    assert doc_url("docs/CONTEXT.md") == "https://github.com/o/r/blob/main/docs/CONTEXT.md"


def test_doc_url_without_repo_is_none(monkeypatch):
    monkeypatch.delenv("GITHUB_REPO", raising=False)
    assert doc_url("docs/CONTEXT.md") is None


def test_doc_title_uses_the_first_heading_else_the_file_name():
    assert doc_title("intro\n\n# The Title\n\n## Sub\n", "docs/a.md") == "The Title"
    assert doc_title("no heading here\n## Sub only", "docs/my-notes.md") == "my-notes"

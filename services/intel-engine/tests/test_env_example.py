import re

from conftest import ENGINE_DIR

ENGINE_SOURCES = [*(ENGINE_DIR / "app").rglob("*.py"), ENGINE_DIR / "main.py"]
READ = re.compile(r"""os\.(?:getenv|environ\.get)\(\s*["']([A-Z_][A-Z0-9_]*)["']""")


def test_env_example_lists_every_variable_the_engine_reads():
    read = set(READ.findall("\n".join(p.read_text() for p in ENGINE_SOURCES)))
    listed = set(re.findall(r"^([A-Z_][A-Z0-9_]*)=", (ENGINE_DIR / ".env.example").read_text(), re.M))
    assert read - listed == set(), sorted(read - listed)


def test_env_example_does_not_list_the_retired_anthropic_key():
    text = (ENGINE_DIR / ".env.example").read_text()
    assert "ANTHROPIC_API_KEY" not in text
    assert "ANTHROPIC_API_KEY" not in (ENGINE_DIR / "compose.yml").read_text()

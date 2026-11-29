from conftest import ENGINE_DIR


def _model(monkeypatch, **env):
    for key in ("ENGINE_CHAT_MODEL", "AI_GATEWAY_API_KEY"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    from app.core.llm import get_chat_model

    return get_chat_model()


def test_chat_model_targets_the_gateway(monkeypatch):
    model = _model(
        monkeypatch, ENGINE_CHAT_MODEL="moonshotai/kimi-k3.1-pro", AI_GATEWAY_API_KEY="gw-key"
    )
    assert model.openai_api_base == "https://ai-gateway.vercel.sh/v1"
    assert model.model_name == "moonshotai/kimi-k3.1-pro"
    assert model.openai_api_key.get_secret_value() == "gw-key"


def test_default_chat_model_is_the_catalogues_fast_claude(monkeypatch):
    model = _model(monkeypatch, AI_GATEWAY_API_KEY="gw-key")
    assert model.model_name == "anthropic/claude-haiku-5.5"


def test_temperature_is_passed_through(monkeypatch):
    monkeypatch.setenv("AI_GATEWAY_API_KEY", "gw-key")
    from app.core.llm import get_chat_model

    assert get_chat_model(0.7).temperature == 0.7


def test_engine_config_reports_the_chat_model(monkeypatch):
    monkeypatch.setenv("ENGINE_CHAT_MODEL", "alibaba/qwen3.8-flash")
    from app.core.brain import EngineConfig

    assert EngineConfig().model == "alibaba/qwen3.8-flash"


def test_brain_uses_get_chat_model():
    source = (ENGINE_DIR / "app/core/brain.py").read_text()
    assert "ChatAnthropic" not in source
    assert "get_chat_model" in source


def test_missing_gateway_key_is_an_error_not_an_openai_fallback(monkeypatch):
    import pytest

    from app.core.llm import get_chat_model

    monkeypatch.delenv("AI_GATEWAY_API_KEY", raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "unrelated-openai-key")
    with pytest.raises(RuntimeError, match="AI_GATEWAY_API_KEY") as error:
        get_chat_model()
    assert "unrelated-openai-key" not in str(error.value)
    monkeypatch.setenv("AI_GATEWAY_API_KEY", "")
    with pytest.raises(RuntimeError, match="AI_GATEWAY_API_KEY"):
        get_chat_model()


def test_importing_main_needs_no_gateway_key():
    import os
    import subprocess
    import sys

    env = {k: v for k, v in os.environ.items() if k not in ("AI_GATEWAY_API_KEY", "OPENAI_API_KEY")}
    result = subprocess.run(
        [sys.executable, "-c", "import main"], cwd=ENGINE_DIR, env=env, capture_output=True, text=True
    )
    assert result.returncode == 0, result.stderr[-600:]

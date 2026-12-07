import importlib
import re
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parents[1]


def _reload_database(monkeypatch, **env):
    for key in ("DB_POOL_SIZE", "DB_MAX_OVERFLOW"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    import app.core.database as database

    return importlib.reload(database)


def test_one_engine_only():
    import app.core.database as database

    assert not hasattr(database, "pool_engine")


def test_pool_size_from_env(monkeypatch):
    database = _reload_database(monkeypatch, DB_POOL_SIZE="4", DB_MAX_OVERFLOW="1")
    assert database.engine.pool.size() == 4
    assert database.engine.pool._max_overflow == 1


def test_pool_defaults_cover_measured_peak(monkeypatch):
    # Measured peak: 5 concurrent brain requests plus one background sync = 6
    # connections, so the pool must hold at least 7 (peak + 1).
    database = _reload_database(monkeypatch)
    pool = database.engine.pool
    assert pool.size() + pool._max_overflow >= 7
    assert pool._pre_ping is True


def test_no_code_uses_pool_engine():
    files = list((ENGINE_DIR / "app").rglob("*.py")) + [ENGINE_DIR / "main.py"]
    offenders = [str(f) for f in files if re.search(r"pool_engine", f.read_text())]
    assert offenders == []

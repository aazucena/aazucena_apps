"""Every service that reports health uses a canonical id (service-ids.json)."""

import re

from conftest import REPO
from monitors import SERVICE_IDS

REPORTERS = [
    "apps/cms/config/cron.ts",
    "services/intel-engine/main.py",
    "apps/analytics/src/app/api/ingest/route.ts",
    "apps/analytics/src/app/api/health/route.ts",
]
SERVICE_RE = re.compile(r"""["']?service["']?\s*:\s*["']([a-z0-9-]+)["']""")


def test_every_reporter_uses_a_canonical_id():
    for path in REPORTERS:
        ids = SERVICE_RE.findall((REPO / path).read_text())
        assert ids, f"{path}: no service id found (does the pattern still match?)"
        unknown = set(ids) - set(SERVICE_IDS)
        assert not unknown, f"{path}: {sorted(unknown)} not in service-ids.json"


def test_cms_cron_and_engine_telemetry_send_the_secret():
    assert "X-Bridge-Secret" in (REPO / "apps/cms/config/cron.ts").read_text()
    assert "X-Bridge-Secret" in (REPO / "services/intel-engine/app/core/telemetry.py").read_text()


def test_cms_cron_runs_every_five_minutes():
    assert "'*/5 * * * *'" in (REPO / "apps/cms/config/cron.ts").read_text()

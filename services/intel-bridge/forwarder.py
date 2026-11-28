"""Forwarding to the analytics ingest route, with honest counters.

A forward only counts when the ingest route accepts it (2xx). A rejection or a
network error is counted and logged with its cause, never swallowed.
"""

import logging
import time

import httpx

log = logging.getLogger("intel_bridge")
TIMEOUT_S = 5


class Forwarder:
    def __init__(self, http: httpx.AsyncClient, url: str, secret: str):
        self.http = http
        self.url = url
        self.secret = secret
        self.forwarded = 0
        self.failed = 0
        self.last_ok_at: float | None = None
        self._warned_no_url = False

    async def forward(self, payload: dict) -> bool:
        if not self.url:
            if not self._warned_no_url:
                log.info("INTERNAL_INGEST_URL is not set: pulses are not forwarded (development)")
                self._warned_no_url = True
            return False
        try:
            response = await self.http.post(
                self.url, json=payload, headers={"x-secret-key": self.secret}, timeout=TIMEOUT_S
            )
        except httpx.HTTPError as e:
            self.failed += 1
            log.warning("forward of %s failed: %s: %s", payload.get("service") or payload.get("type"), type(e).__name__, e)
            return False
        if not response.is_success:
            self.failed += 1
            log.warning(
                "forward of %s rejected: HTTP %s", payload.get("service") or payload.get("type"), response.status_code
            )
            return False
        self.forwarded += 1
        self.last_ok_at = time.time()
        return True

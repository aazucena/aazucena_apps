"""The bridge's own status page: plain HTML, no external requests.

It is public, so it shows status and latency only. Check messages carry internal
hostnames and raw errors; they stay in the logs and in ClickHouse.
"""

from html import escape

from checks import CheckResult

MARK = {"UP": "OK", "DEGRADED": "◆", "DOWN": "▲"}

STYLE = """
body { margin: 0; padding: 24px 16px; background: #0b1014; color: #e6edf1;
       font: 14px/1.5 ui-monospace, "Fira Code", monospace; }
main { max-width: 720px; margin: 0 auto; }
h1 { font-size: 16px; margin: 0 0 4px; }
p { margin: 0 0 16px; color: #9fb0ba; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 8px; border-bottom: 1px solid #22303a; vertical-align: top; }
th { color: #9fb0ba; font-weight: normal; }
.UP { color: #4fd18b; } .DEGRADED { color: #f2c14e; } .DOWN { color: #ff7a6b; }
"""


def render_status(results: list[CheckResult], uptime_s: int, forwarded: int, failed: int, last_cycle: str | None) -> str:
    rows = "".join(
        f"<tr><td>{escape(r.service)}</td>"
        f'<td class="{escape(r.status)}">{MARK.get(r.status, "")} {escape(r.status)}</td>'
        f"<td>{r.latency_ms} ms</td></tr>"
        for r in results
    ) or '<tr><td colspan="3">No check has run yet.</td></tr>'
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="5">
<title>intel-bridge status</title>
<style>{STYLE}</style>
</head>
<body>
<main>
<h1>intel-bridge</h1>
<p>Up {uptime_s} s · forwarded {forwarded} · failed {failed} · last cycle {escape(last_cycle or "not yet")}</p>
<table>
<thead><tr><th>Service</th><th>Status</th><th>Latency</th></tr></thead>
<tbody>{rows}</tbody>
</table>
</main>
</body>
</html>
"""

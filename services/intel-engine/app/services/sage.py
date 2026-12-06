import json
from typing import List, Dict, Any
from app.core.clickhouse import ch_core
from app.services.matching import matches_any

class Sage:
    def __init__(self):
        self.TRAFFIC_KEYWORDS = ["traffic", "visitor", "visitors", "popular", "popularity"]
        self.ENTITY_KEYWORDS = self.TRAFFIC_KEYWORDS

    def is_relevant(self, query: str) -> bool:
        """Checks if the query asks about site traffic. Sage serves only the public aggregate."""
        return matches_any(query, self.ENTITY_KEYWORDS)

    async def get_traffic_summary(self) -> str:
        """Fetches a summary of traffic from first-party telemetry (visits and page views)."""
        try:
            client = ch_core.get_analytics_client()
            # Visits (per-tab sessions) and page views for the last 24 hours. Unique visitors
            # come with the visitor-experience lab's daily-salt count.
            query = """
                SELECT
                    uniqIf(sessionId, event = 'PageView') as visits,
                    countIf(event = 'PageView') as page_views
                FROM analytics.telemetry_events
                WHERE timestamp >= subtractHours(now(), 24)
            """
            result = client.query(query)
            row = result.result_rows[0] if result.result_rows else (0, 0)
            if not row[1]:
                return "No traffic data recorded in the last 24 hours."
            return f"Traffic (24h): {row[0]} visits, {row[1]} page views."
        except Exception as e:
            # The raw error stays in the server log; the visitor-facing context gets a plain line.
            print(f"[Sage] Error fetching traffic: {e}")
            return "Traffic data unavailable."

    async def discover_knowledge(self, query: str) -> str:
        """Combined insights based on query context."""
        insights = "\n---\n[KNOWLEDGE_SOURCE]: Telemetry Sage (Real-time Analytics)\n"
        
        if matches_any(query, self.TRAFFIC_KEYWORDS):
            insights += await self.get_traffic_summary() + "\n"
            
        insights += "---\n"
        return insights

# Global Instance
sage = Sage()
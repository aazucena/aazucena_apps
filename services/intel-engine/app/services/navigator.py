import os
from typing import List, Dict, Any
from app.services.matching import matches_any

class NavigatorExpert:
    """
    Expert specialized in Monorepo Logistics and Architectural Routing.
    Maps out the 'paths' between services, apps, and packages.
    """
    KEYWORDS = [
        "route", "routes", "routing", "routed", "router", "routers",
        "flow", "flows", "flowing",
        "path", "paths", "pathway", "pathways",
        "workflow", "workflows",
        "connect", "connects", "connected", "connecting", "connection", "connections",
        "architecture", "architectures", "structure", "structures",
        "how does", "pipeline", "pipelines",
    ]

    # Inflections of the pipeline-name words that a question would use.
    PIPELINE_EXTRA_WORDS = {"deployments": ["deployment", "deploy", "deploys", "deployed", "deploying"]}

    def __init__(self):
        self.service_map = {
            "telemetry": ["portfolio", "intel-bridge", "clickhouse", "analytics"],
            "cms_data": ["strapi", "postgres", "cloudinary", "portfolio"],
            "ai_inference": ["analytics", "intel-engine", "langsmith"],
            "deployments": ["vercel", "railway", "circleci"]
        }

    def is_relevant(self, query: str) -> bool:
        """Determines if the query asks about routing, flow, or monorepo structure."""
        return matches_any(query, self.KEYWORDS)

    async def discover_knowledge(self, query: str) -> str:
        """Simulates architectural pathfinding logic."""
        print(f"🧭 [Navigator] Mapping architectural path for: {query}")
        
        # Simple logic to find related pipelines
        found_paths = []
        for pipeline, services in self.service_map.items():
            words = pipeline.split("_") + self.PIPELINE_EXTRA_WORDS.get(pipeline, [])
            if matches_any(query, words):
                found_paths.append(f"PIPELINE: {pipeline.upper()}\nPATH: {' ➔ '.join(services)}")
        
        if not found_paths:
            return "NAVIGATOR_INFO: Monorepo uses a pnpm-workspace structure with apps/ and packages/ layers. Turborepo handles task orchestration."
            
        return "\n\n".join(found_paths)

# Global Instance
navigator = NavigatorExpert()

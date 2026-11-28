import asyncio
from typing import List, Dict, Any
from sqlalchemy import text
from app.core.database import AsyncSessionLocal
from app.services.embedder import Embedder, get_embedder

class KnowledgeRetriever:
    def __init__(self):
        self._embedder: Embedder | None = None

    @property
    def embedder(self) -> Embedder:
        """Resolved on first use so importing this module never needs provider keys."""
        if self._embedder is None:
            self._embedder = get_embedder()
        return self._embedder

    async def find_relevant_docs(self, query: str, top_k: int = 5) -> List[Dict[str, Any]]:
        query_vector = await asyncio.to_thread(self.embedder.embed_query, query)

        # Blended score: cosine distance minus a recency boost (max 0.1, decays to 0 over 30 days).
        # Ensures recently re-indexed content surfaces over stale chunks when similarity is close.
        search_query = text("""
            SELECT content, source, metadata,
                   (embedding <=> :vector) as distance,
                   (embedding <=> :vector) - GREATEST(0.0,
                       0.1 * (1.0 - EXTRACT(EPOCH FROM (NOW() - updated_at)) / (30.0 * 86400.0))
                   ) as blended_score
            FROM knowledge_items
            ORDER BY blended_score ASC
            LIMIT :limit
        """)

        async with AsyncSessionLocal() as session:
            result = await session.execute(
                search_query,
                {"vector": str(query_vector), "limit": top_k}
            )

            docs = []
            for row in result:
                docs.append({
                    "content": row.content,
                    "source": row.source,
                    "distance": float(row.distance)
                })

            return docs

# Global Instance
retriever = KnowledgeRetriever()
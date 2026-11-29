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

    async def find_relevant_docs(
        self,
        query: str,
        top_k: int = 5,
        include_internal: bool = False,
        source_type: str | None = None,
        embedder: Embedder | None = None,
        recency_boost: bool = True,
    ) -> List[Dict[str, Any]]:
        """Search one embedding model's rows. Rin sees public rows only unless include_internal.

        `recency_boost=False` orders by cosine distance alone; the retrieval gate
        uses it so rows indexed today don't outrank older rows of the other model.
        """
        embedder = embedder or self.embedder
        query_vector = await asyncio.to_thread(embedder.embed_query, query)

        filters = ["embedding_model = :model"]
        params: Dict[str, Any] = {
            "vector": str(query_vector),
            "model": embedder.model_id,
            "limit": top_k,
        }
        if not include_internal:
            filters.append("visibility = 'public'")
        if source_type:
            filters.append("type = :source_type")
            params["source_type"] = source_type

        # Blended score: cosine distance minus a recency boost (max 0.1, decays to 0 over 30 days).
        # Ensures recently re-indexed content surfaces over stale chunks when similarity is close.
        order_by = "blended_score" if recency_boost else "distance"
        search_query = text(f"""
            SELECT content, source, title, url, type, metadata,
                   (embedding <=> :vector) as distance,
                   (embedding <=> :vector) - GREATEST(0.0,
                       0.1 * (1.0 - EXTRACT(EPOCH FROM (NOW() - updated_at)) / (30.0 * 86400.0))
                   ) as blended_score
            FROM knowledge_items
            WHERE {" AND ".join(filters)}
            ORDER BY {order_by} ASC
            LIMIT :limit
        """)

        async with AsyncSessionLocal() as session:
            result = await session.execute(search_query, params)
            return [
                {
                    "content": row.content,
                    "source": row.source,
                    "title": row.title,
                    "url": row.url,
                    "type": row.type,
                    "distance": float(row.distance),
                }
                for row in result
            ]

# Global Instance
retriever = KnowledgeRetriever()
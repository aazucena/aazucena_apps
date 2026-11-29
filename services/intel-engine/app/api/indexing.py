import os
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException
from app.services.embedder import EmbeddingError, get_embedder
from app.services.indexer import indexer
from app.services.retriever import retriever
from app.services.strapi_source import index_strapi
from app.api.schemas import KnowledgeSearchRequest, KnowledgeSyncResponse

router = APIRouter()

@router.get("/search")
async def search_knowledge_get(q: str, top_k: int = 5):
    """GET-friendly search used by portfolio RAG context fetcher. Public rows only."""
    results = await retriever.find_relevant_docs(q, top_k=top_k, include_internal=False)
    return {"results": results}

@router.post("/search")
async def search_knowledge(request: KnowledgeSearchRequest):
    """Search the vectorized knowledge base for a query. Public rows only."""
    results = await retriever.find_relevant_docs(
        request.query, top_k=request.limit, include_internal=False
    )
    return {"query": request.query, "results": results}

@router.post("/sync", response_model=KnowledgeSyncResponse)
async def sync_knowledge(
    background_tasks: BackgroundTasks,
    force: bool = False,
    target: Literal["docs", "strapi", "all"] = "all",
    embedder: Literal["voyage", "gateway"] | None = None,
):
    """Triggers a knowledge re-sync of the docs (GitHub in production, local /app/data in dev),
    the public CMS content (the portfolio's knowledge export), or both.

    `embedder` builds rows for that embedder instead of the current one, so a new
    model's rows can exist before it becomes current.
    """
    try:
        chosen = get_embedder(embedder) if embedder else None
    except EmbeddingError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if target == "strapi":
        background_tasks.add_task(index_strapi, force=force, embedder=chosen)
        return {"status": "indexing_queued", "target": "strapi"}

    if os.getenv("GITHUB_REPO"):
        background_tasks.add_task(indexer.index_github_docs, force=force, embedder=chosen)
        docs_target = "github"
    else:
        background_tasks.add_task(indexer.index_docs_folder, "/app/data", force=force, embedder=chosen)
        docs_target = "/app/data"
    if target == "all":
        background_tasks.add_task(index_strapi, force=force, embedder=chosen)
        return {"status": "indexing_queued", "target": f"{docs_target}+strapi"}
    return {"status": "indexing_queued", "target": docs_target}

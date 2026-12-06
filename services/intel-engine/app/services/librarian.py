from app.services.matching import matches_any
from app.services.retriever import retriever


class Librarian:
    def __init__(self):
        # Keywords that make a query worth sending to the public CMS index.
        self.ENTITY_KEYWORDS = (
            "project", "projects",
            "skill", "skills",
            "experience", "experiences", "experienced",
            "award", "awards", "awarded",
            "education", "educated",
            "portfolio", "portfolios",
            "blog", "blogs",
            "post", "posts", "posted",
            "testimonial", "testimonials",
            "prompt", "prompts", "prompting",
        )

    def is_relevant(self, query: str) -> bool:
        """Checks if any entity keywords exist in the query."""
        return matches_any(query, self.ENTITY_KEYWORDS)

    async def discover_knowledge(self, query: str, limit: int = 3) -> str:
        """Searches the public indexed CMS content and returns one section per hit.

        Reads the knowledge index (type "strapi", public rows only), never the raw
        Strapi tables, so draft and hidden rows cannot reach an answer.
        """
        if not self.is_relevant(query):
            return ""

        docs = await retriever.find_relevant_docs(query, top_k=limit, source_type="strapi")
        return "".join(
            f"\n---\n[KNOWLEDGE_SOURCE]: {doc['title']} ({doc['url']})\n{doc['content']}\n---\n"
            for doc in docs
        )


# Global Instance
librarian = Librarian()

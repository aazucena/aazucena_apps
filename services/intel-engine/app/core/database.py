import os
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker, declarative_base
from sqlalchemy import Column, String, Text, Integer, DateTime, JSON, MetaData, Table
from pgvector.sqlalchemy import Vector
from datetime import datetime
from contextlib import asynccontextmanager

DATABASE_URL = os.getenv("DATABASE_URL", "")
# Convert standard URL to async driver URL
if DATABASE_URL.startswith("postgresql://"):
    ASYNC_DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://")
else:
    ASYNC_DATABASE_URL = DATABASE_URL

# The one engine for every query. Pool size comes from the environment.
# Defaults come from a measured peak (2026-12-07, scratch run against pgvector
# 0.8.1-pg16): 5 concurrent brain requests, each holding one session at a time
# (the expert lookup, then retrieval), plus one background knowledge sync held
# 6 connections at once. Capacity is peak + 1 = 7: 5 kept open, 2 overflow.
# pool_pre_ping drops a connection the server closed while it sat idle.
DB_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "5"))
DB_MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "2"))
engine = create_async_engine(
    ASYNC_DATABASE_URL,
    echo=False,
    pool_size=DB_POOL_SIZE,
    max_overflow=DB_MAX_OVERFLOW,
    pool_pre_ping=True,
)
AsyncSessionLocal = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

Base = declarative_base()
metadata = MetaData()

# Helper to access reflected tables
reflected_tables = {}

async def reflect_db():
    """Reflects all tables in the database into the metadata object."""
    async with engine.begin() as conn:
        # Standard SQLAlchemy reflect is synchronous, so we run it in a thread-safe way
        # or use the engine to perform the heavy lifting.
        # For simplicity and performance, we'll do this once at startup.
        print("🔍 [Database] Reflecting Strapi schema...")
        await conn.run_sync(metadata.reflect)
        for table_name in metadata.tables:
            reflected_tables[table_name] = metadata.tables[table_name]
        print(f"✅ [Database] Reflected {len(reflected_tables)} tables.")

def get_table(name: str) -> Table:
    """Returns a reflected table object by name."""
    return reflected_tables.get(name)

class KnowledgeChunk(Base):
    __tablename__ = "knowledge_items"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(String(255), nullable=True) # Strapi v5 document identifier
    title = Column(String, nullable=False)
    slug = Column(String, nullable=False, unique=True)
    content = Column(Text, nullable=False)
    source = Column(String, nullable=False)
    type = Column(String, default="docs")
    extra_metadata = Column(JSON, name="metadata") 
    embedding = Column(Vector(1024)) # Matches voyage-3
    file_hash = Column(String(64), nullable=True) # MD5/SHA hash of the original file
    embedding_model = Column(String(128), nullable=True) # model that made `embedding`
    visibility = Column(String(16), nullable=True) # 'public' or 'internal'
    url = Column(Text, nullable=True) # link to the source page
    
    # Strapi v5 Audit & Localization
    locale = Column(String(255), default="en")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    published_at = Column(DateTime, default=datetime.utcnow)
    created_by_id = Column(Integer, nullable=True)
    updated_by_id = Column(Integer, nullable=True)

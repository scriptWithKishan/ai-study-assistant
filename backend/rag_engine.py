"""
Phase 2 Module: Separated Retrieval & Constrained Generation (RAG Engine).

Architecture contract:
- Stage A (Retrieval): Deterministic vector search in ChromaDB filtered strictly
  by user_id and doc_type. Never invokes an LLM.
- Stage B (Generation): Passes ONLY Stage A retrieved chunks + metadata citations
  into the LLM with strict grounding rules.
"""

import chromadb

from backend.config import settings


def get_chroma_client() -> chromadb.PersistentClient:
    return chromadb.PersistentClient(path=str(settings.resolved_chroma_dir))


def check_vector_store() -> bool:
    try:
        client = get_chroma_client()
        client.heartbeat()
        return True
    except Exception:
        return False

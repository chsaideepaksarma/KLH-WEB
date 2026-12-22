"""Simple bridge wrapping hybrid_search for the academic engine modules."""

from typing import List, Dict, Any
from rag_pipeline import hybrid_search


def search_regulations(query: str, top_k: int = 8) -> List[Dict[str, Any]]:
    """Retrieve the top relevant passages from the indexed KLH_Document.pdf."""
    return hybrid_search(query, top_k=top_k)

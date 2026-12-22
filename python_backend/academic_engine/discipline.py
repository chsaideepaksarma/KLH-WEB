"""Disciplinary and malpractice penalty lookup helper."""

from typing import List, Dict, Any


def format_malpractice_evidence(retrieved_chunks: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Filter retrieved regulation passages to malpractice and plagiarism rules."""
    keywords = ("malpractice", "unfair", "impersonation", "plagiarism", "penalty", "clause")
    matches = [
        c for c in retrieved_chunks
        if any(k in c.get("content", "").lower() or k in c.get("section_heading", "").lower()
               for k in keywords)
    ]
    return {
        "status": "calculated" if matches else "insufficient_evidence",
        "matched_count": len(matches),
        "evidence": matches[:4],
    }

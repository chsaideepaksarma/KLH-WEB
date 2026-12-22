"""
Reproducible CLI script to index KLH_Document.pdf for the Python FastAPI backend.

Usage:
    python index_document.py ../data/uploads/KLH_Document.pdf
"""

import sys
from rag_pipeline import build_and_save_index

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python index_document.py <path_to_KLH_Document.pdf>")
        sys.exit(1)
    summary = build_and_save_index(sys.argv[1])
    print(f"Indexed {summary['chunk_count']} chunks into {summary['index_dir']}")

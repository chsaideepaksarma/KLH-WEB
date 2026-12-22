"""
Hybrid RAG pipeline for KLH_Document.pdf:
  1. Docling extracts text and tables while preserving page numbers and headings.
  2. BGE-small-en-v1.5 encodes chunks into normalized dense vectors.
  3. FAISS stores vectors for fast semantic retrieval.
  4. BM25 provides exact keyword retrieval (great for numbers, clauses, codes).
  5. Cross-encoder optionally reranks merged candidates for higher precision.
"""

import json
import pickle
from pathlib import Path
from typing import List, Dict, Any

INDEX_DIR = Path(__file__).resolve().parent.parent / "data" / "python_index"
EMBED_MODEL_NAME = "BAAI/bge-small-en-v1.5"
RERANK_MODEL_NAME = "cross-encoder/ms-marco-MiniLM-L-6-v2"


def extract_chunks_with_docling(pdf_path: str) -> List[Dict[str, Any]]:
    """Extract text and tables from KLH_Document.pdf preserving page & section info."""
    from docling.document_converter import DocumentConverter

    converter = DocumentConverter()
    result = converter.convert(pdf_path)
    doc = result.document

    chunks: List[Dict[str, Any]] = []
    active_heading = "General Regulations"
    part = 1

    # Walk document items in reading order so headings and tables stay attached.
    for item, _level in doc.iterate_items():
        text = getattr(item, "text", None)
        label = str(getattr(item, "label", "")).lower()
        prov = getattr(item, "prov", []) or []
        page_number = prov[0].page_no if prov else 1

        # Export tables as markdown to keep rows/columns aligned.
        if "table" in label and hasattr(item, "export_to_markdown"):
            table_md = item.export_to_markdown(doc=doc).strip()
            if table_md:
                chunks.append({
                    "chunk_id": f"P{page_number}-T{part}",
                    "page_number": page_number,
                    "section_heading": active_heading,
                    "content": table_md,
                    "has_table": True,
                })
                part += 1
            continue

        if not text or not text.strip():
            continue
        cleaned = text.strip()
        if "heading" in label or "title" in label:
            active_heading = cleaned
            continue

        chunks.append({
            "chunk_id": f"P{page_number}-C{part}",
            "page_number": page_number,
            "section_heading": active_heading,
            "content": cleaned,
            "has_table": False,
        })
        part += 1

    return chunks


def build_and_save_index(pdf_path: str) -> dict:
    """Reproducibly build FAISS + BM25 indexes from KLH_Document.pdf."""
    import faiss
    import numpy as np
    from rank_bm25 import BM25Okapi
    from sentence_transformers import SentenceTransformer

    INDEX_DIR.mkdir(parents=True, exist_ok=True)
    chunks = extract_chunks_with_docling(pdf_path)
    if not chunks:
        raise ValueError("No text or tables were extracted from the supplied PDF.")

    model = SentenceTransformer(EMBED_MODEL_NAME)
    texts = [f"{c['section_heading']}\n{c['content']}" for c in chunks]
    embeddings = model.encode(texts, normalize_embeddings=True)
    embeddings = np.asarray(embeddings, dtype="float32")

    # Inner-product index on L2-normalized vectors equals cosine similarity.
    faiss_index = faiss.IndexFlatIP(embeddings.shape[1])
    faiss_index.add(embeddings)
    faiss.write_index(faiss_index, str(INDEX_DIR / "faiss.index"))

    tokenized_corpus = [t.lower().split() for t in texts]
    bm25 = BM25Okapi(tokenized_corpus)
    with open(INDEX_DIR / "bm25.pkl", "wb") as f:
        pickle.dump(bm25, f)

    with open(INDEX_DIR / "chunks.json", "w", encoding="utf-8") as f:
        json.dump(chunks, f, indent=2, ensure_ascii=False)

    return {"chunk_count": len(chunks), "index_dir": str(INDEX_DIR)}


def hybrid_search(query: str, top_k: int = 6, use_reranker: bool = True) -> List[Dict[str, Any]]:
    """Combine FAISS semantic hits and BM25 keyword hits, with optional Cross-encoder rerank."""
    import faiss
    import numpy as np
    from sentence_transformers import SentenceTransformer

    chunks_path = INDEX_DIR / "chunks.json"
    if not chunks_path.exists():
        return []

    chunks = json.loads(chunks_path.read_text(encoding="utf-8"))
    faiss_index = faiss.read_index(str(INDEX_DIR / "faiss.index"))
    with open(INDEX_DIR / "bm25.pkl", "rb") as f:
        bm25 = pickle.load(f)

    # 1. Dense vector retrieval (BGE-small-en-v1.5 + FAISS)
    embed_model = SentenceTransformer(EMBED_MODEL_NAME)
    q_vec = embed_model.encode([query], normalize_embeddings=True)
    q_vec = np.asarray(q_vec, dtype="float32")
    _vec_scores, vec_indices = faiss_index.search(q_vec, min(15, len(chunks)))

    # 2. Keyword retrieval (BM25)
    bm25_scores = bm25.get_scores(query.lower().split())
    bm25_indices = np.argsort(bm25_scores)[::-1][:15]

    # 3. Merge unique candidates
    candidate_ids = list(dict.fromkeys([int(i) for i in vec_indices[0]] + [int(i) for i in bm25_indices]))
    candidates = [chunks[i] for i in candidate_ids if 0 <= i < len(chunks)]

    # 4. Optional Cross-encoder reranking
    if use_reranker and candidates:
        try:
            from sentence_transformers import CrossEncoder
            reranker = CrossEncoder(RERANK_MODEL_NAME)
            pairs = [(query, f"{c['section_heading']}\n{c['content']}") for c in candidates]
            scores = reranker.predict(pairs)
            ranked = sorted(zip(candidates, scores), key=lambda x: float(x[1]), reverse=True)
            return [item[0] for item in ranked[:top_k]]
        except Exception:
            pass

    return candidates[:top_k]

# KLH Academic Rules Assistant — One-Page Technical Note
**GENesis AI 1.0 Hackathon**

## 1. Document Ingestion & Chunking
The sole regulatory authority is **`KLH_Document.pdf`** (28 PDF pages, printed pages 2–29, Y25 B.Tech. Artificial Intelligence and Data Science).

- **Live Web Indexer (`server/rag/pdfIndexer.ts`)**: Extracts text runs with `pdfjs-dist`, groups items by vertical Y-coordinate to reconstruct reading-order rows, and inserts ` | ` separators across column gaps so tables (College of Engineering assessment split, Absolute & Relative grading scales, malpractice clauses, flexibility matrix) stay aligned. Each chunk stores:
  - `page_number` (1-based PDF page)
  - `printed_page` (header page number, e.g., 2–29)
  - `section_heading` (detected regulatory heading, e.g., *Attendance requirements leading to promotion*, *Grading Process*, *Malpractice penalty policy*)
  - `has_table` flag
- **Chunking Window**: ~950 characters with a 2-line trailing overlap, flushing cleanly on section heading transitions so clauses from unrelated sections are not mixed.
- **Companion Python Pipeline (`python_backend/rag_pipeline.py`)**: Uses **Docling** to extract headings and export tables directly to Markdown, preserving the exact same page and heading metadata.

## 2. Hybrid Retrieval & Reranking
Pure keyword search misses paraphrases; pure dense search can miss exact percentages, grades, or clause numbers (`78%`, `85%`, `40`, `Clause 3`). We combine both:

- **Web App (`server/rag/retriever.ts`)**:
  1. **Okapi BM25** keyword scoring (`k1 = 1.5`, `b = 0.75`) over heading-weighted tokens (`headings × 2 + body`), keeping numeric tokens and percentages intact.
  2. **Sub-linear TF-IDF Cosine Similarity** over the same corpus.
  3. **Reciprocal Rank Fusion (`RRF_K = 60`)** merging both rankings, reranked with query-term coverage and heading-match bonuses.
  4. Top **6 chunks** are passed to the LLM and displayed to the user with expandable raw excerpts and one-click PDF page links.
- **Companion Python Backend (`python_backend/`)**: Embeds chunks with **`BAAI/bge-small-en-v1.5`** in **FAISS** (`IndexFlatIP` on L2-normalized vectors), merges with **`rank-bm25`**, and optionally reranks via **`cross-encoder/ms-marco-MiniLM-L-6-v2`**.

## 3. Prompt Design & Grounding Rules
The system prompt (`server/rag/orchestrator.ts`) enforces strict zero-hallucination behavior:

1. **Closed-world evidence**: Answer strictly from retrieved `KLH_Document.pdf` excerpts, deterministic engine calculations, and authorized student records.
2. **Mandatory citations**: Every claim cites `[Section Heading, Printed Page X / PDF Page Y]`.
3. **Out-of-scope refusal**: If retrieved excerpts do not cover the question, explicitly respond: *"This information is unavailable in the supplied KLH_Document.pdf."*
4. **Missing student data transparency**: Unknown records for `student_id: 2710030001` are reported as unavailable instead of fabricated.
5. **Deterministic separation**: All math (attendance %, weighted GPA, enrolled credits) and all RBAC permission checks run deterministically in backend code—never inside the LLM.
6. **Low-temperature decoding**: Groq API (`openai/gpt-oss-120b` default) is invoked with `temperature: 0.1` via server-side proxy; user-supplied API keys remain strictly in browser memory.

# KLH Academic Rules Assistant
**GENesis AI 1.0 Hackathon**

A document-grounded, personalized Academic Rules Assistant with role-based Student and Faculty dashboards, modular CSV storage, deterministic academic rule modules, hybrid retrieval with exact section/page citations, and user-supplied Groq API integration (`openai/gpt-oss-120b` default).

---

## Live Web App Architecture (Runs Automatically on Port 3000)

The live preview runs a full-stack **React + Tailwind CSS** frontend served by **Express (`server.ts`)**:

- **Storage (`server/storage/csvRepository.ts`)**: Reads and writes `data/students.csv`, `data/faculty.csv`, `data/attendance.csv`, `data/grades.csv`, `data/enrollments.csv`, `data/academic_history.csv`, and `data/audit_log.csv`. Initializes with **exactly one** student row (`student_id: 2710030001`) with all personal fields left blank.
- **Auth & RBAC (`server/auth/`)**: Uses `scrypt` password hashing with random per-user salts and server-verified in-memory Bearer sessions. Enforces role permissions on every protected route:
  - **Student**: Read-only access to their own records across `Students`, `Attendance`, `Grades`, `Enrollments`, and `Academic History`.
  - **Non-admin Faculty**: Read-only search and retrieval of student records.
  - **Admin Faculty**: Full management (add/edit/soft-delete/restore students and faculty, assign faculty roles, enter student academic records, upload `KLH_Document.pdf`, view audit logs).
- **Academic Engine (`server/academic/`)**: 7 separate deterministic modules (`attendance.ts`, `grading.ts`, `examination.ts`, `registration.ts`, `honoursMinor.ts`, `malpractice.ts`, `branchChange.ts`). Zero invented thresholds — every rule constant must come from retrieved `KLH_Document.pdf` evidence.
- **RAG Pipeline (`server/rag/`)**: Pure-JS PDF page/table extraction (`pdfjs-dist`), hybrid BM25 + cosine vector retrieval with Reciprocal Rank Fusion, and server-side Groq API proxy (BYOK — keys are never logged, persisted, or written to CSV).

### First-Run Setup
1. Start the app (`npm run dev` or preview server).
2. On the Login screen, complete the one-time **Initial Admin Faculty Setup** form to create your Admin Faculty account (and optionally assign an initial password for student `2710030001`).
   - Alternatively, set `ADMIN_FACULTY_ID` and `ADMIN_FACULTY_PASSWORD` in `.env`.
3. Sign in as **Admin Faculty** and upload your official **`KLH_Document.pdf`** in the **Document Index** tab.
4. Populate legitimate student/faculty records via the dashboard without editing CSV files directly.
5. Supply your own **Groq API key** inside the **Rules Assistant** tab for synthesized, document-cited answers (held strictly in browser memory for the current session).

---

## Companion Python FastAPI Backend (`python_backend/`)

For local hackathon deployment using the full Python AI stack (**FastAPI + Pandas + Docling + BGE-small-en-v1.5 + FAISS + BM25 + Cross-encoder + Groq**), run the companion backend pointing to the exact same `../data/*.csv` files:

```bash
cd python_backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 1. Index KLH_Document.pdf reproducibly (preserves page numbers & headings)
python index_document.py ../data/uploads/KLH_Document.pdf

# 2. Run FastAPI server
uvicorn main:app --reload --port 8000
```

Interactive API docs will be available at `http://localhost:8000/docs`.

---

## Folder Structure

```text
data/                     # Created at runtime; CSV tables & uploaded PDF (never served statically)
server/
  types.ts                # Shared backend interfaces
  auth/                   # scrypt password hashing, session store & RBAC middleware
  storage/csvRepository.ts# Modular CSV data-access layer (swappable for MongoDB/SQL)
  academic/               # 7 separate deterministic academic rule modules
  rag/                    # PDF indexer, hybrid BM25+vector retriever, Groq proxy, orchestrator
src/
  components/             # LoginView, StudentDashboard, FacultyDashboard, Admin & RAG panels
  api.ts                  # Typed client with in-memory Bearer token
  types.ts                # Shared frontend types
python_backend/           # Beginner-friendly FastAPI + Docling + FAISS + BM25 + Groq mirror
  academic_engine/        # Separate Python modules for all 7 rule areas
  storage_csv.py          # Pandas CSV storage module
  rag_pipeline.py         # Docling + BGE-small-en-v1.5 + FAISS + BM25 + Cross-encoder
  index_document.py       # Reproducible CLI PDF indexer
  main.py                 # FastAPI routes
```

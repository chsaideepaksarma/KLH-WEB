"""
Companion FastAPI backend for the KLH Academic Rules Assistant.

Shares the exact same ../data/*.csv storage directory as the Express web app.
Uses Groq API (user-supplied key via X-Groq-Api-Key header — never logged or stored).
"""

import json
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
from groq import Groq

from storage_csv import init_csv_files, get_student_records
from rag_pipeline import hybrid_search

init_csv_files()
app = FastAPI(title="KLH Academic Rules Assistant API")

STRICT_SYSTEM_PROMPT = (
    "Answer ONLY using the provided KLH_Document.pdf excerpts and verified student records. "
    "Cite exact section headings and page numbers. Never invent KLH rules or thresholds. "
    "If unavailable in the supplied document, state that explicitly."
)


class AskRequest(BaseModel):
    question: str
    student_id: str | None = None
    model: str = "openai/gpt-oss-120b"


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/rag/ask")
def ask_rules(req: AskRequest, x_groq_api_key: str | None = Header(default=None)):
    excerpts = hybrid_search(req.question, top_k=6)
    student_data = get_student_records(req.student_id) if req.student_id else {}

    if not excerpts:
        return {
            "answer": "This information is unavailable because KLH_Document.pdf has not been indexed yet.",
            "citations": [],
            "student_data_consulted": bool(student_data),
        }

    if not x_groq_api_key:
        return {
            "answer": "Add your Groq API key in the X-Groq-Api-Key header to synthesize an answer.",
            "citations": excerpts,
            "student_data_consulted": bool(student_data),
        }

    try:
        client = Groq(api_key=x_groq_api_key.strip())
        evidence_text = "\n\n".join(
            f"[{c['section_heading']} | Page {c['page_number']}]\n{c['content']}"
            for c in excerpts
        )
        completion = client.chat.completions.create(
            model=req.model,
            temperature=0.1,
            messages=[
                {"role": "system", "content": STRICT_SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": (
                        f"Question: {req.question}\n\n"
                        f"Student Records: {json.dumps(student_data)}\n\n"
                        f"Document Evidence:\n{evidence_text}"
                    ),
                },
            ],
        )
        return {
            "answer": completion.choices[0].message.content,
            "citations": excerpts,
            "model": req.model,
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Groq request failed: {exc}")

"""
Modular CSV storage layer using Pandas.

This file is the only Python module that reads or writes the CSV database files
inside ../data/. Replacing CSV storage later with MongoDB or PostgreSQL only
requires rewriting the functions in this file.
"""

from pathlib import Path
from datetime import datetime, timezone
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
INITIAL_STUDENT_ID = "2710030001"

TABLE_COLUMNS = {
    "students": [
        "student_id", "name", "email", "branch", "program", "semester",
        "section", "academic_year", "admission_year", "phone",
        "password_hash", "is_deleted", "created_at", "updated_at",
    ],
    "faculty": [
        "faculty_id", "name", "email", "department", "designation",
        "role", "password_hash", "is_deleted", "created_at", "updated_at",
    ],
    "attendance": [
        "record_id", "student_id", "semester", "course_code", "course_name",
        "classes_conducted", "classes_attended", "condonation_status",
        "remarks", "is_deleted", "updated_at",
    ],
    "grades": [
        "record_id", "student_id", "semester", "course_code", "course_name",
        "credits", "grade", "grade_points", "result_status", "exam_type",
        "is_deleted", "updated_at",
    ],
    "enrollments": [
        "record_id", "student_id", "semester", "course_code", "course_name",
        "credits", "course_type", "enrollment_status", "academic_year",
        "is_deleted", "updated_at",
    ],
    "academic_history": [
        "record_id", "student_id", "semester", "academic_year",
        "credits_registered", "credits_earned", "sgpa", "cgpa",
        "active_backlogs", "promotion_status", "remarks", "is_deleted", "updated_at",
    ],
}


def init_csv_files() -> None:
    """Create missing CSV files and seed exactly one blank student (2710030001)."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    for table, columns in TABLE_COLUMNS.items():
        path = DATA_DIR / f"{table}.csv"
        if not path.exists():
            if table == "students":
                now = datetime.now(timezone.utc).isoformat()
                row = {col: "" for col in columns}
                row.update({
                    "student_id": INITIAL_STUDENT_ID,
                    "is_deleted": "false",
                    "created_at": now,
                    "updated_at": now,
                })
                pd.DataFrame([row], columns=columns).to_csv(path, index=False)
            else:
                pd.DataFrame(columns=columns).to_csv(path, index=False)


def read_table(table: str) -> pd.DataFrame:
    """Read a CSV table safely as strings so IDs like 2710030001 keep exact format."""
    path = DATA_DIR / f"{table}.csv"
    if not path.exists():
        return pd.DataFrame(columns=TABLE_COLUMNS[table])
    return pd.read_csv(path, dtype=str).fillna("")


def get_student_records(student_id: str) -> dict:
    """Fetch active profile and academic records for one student_id."""
    students = read_table("students")
    match = students[(students["student_id"] == student_id) & (students["is_deleted"] != "true")]
    if match.empty:
        return {}

    profile = match.iloc[0].drop(labels=["password_hash"], errors="ignore").to_dict()

    def filter_active(name: str) -> list[dict]:
        df = read_table(name)
        rows = df[(df["student_id"] == student_id) & (df["is_deleted"] != "true")]
        return rows.to_dict(orient="records")

    return {
        "student": profile,
        "attendance": filter_active("attendance"),
        "grades": filter_active("grades"),
        "enrollments": filter_active("enrollments"),
        "academic_history": filter_active("academic_history"),
    }

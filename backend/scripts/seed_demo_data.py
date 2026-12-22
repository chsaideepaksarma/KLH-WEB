#!/usr/bin/env python3
"""
Seed Synthetic Demonstration Data for the KLH Academic Portal.

Purpose:
  - Retains the original initial student ID `2710030001` untouched (blank fields).
  - Adds 14 synthetic student accounts (2710030002 - 2710030015) covering varied
    attendance, grading, medical condonation, missing/incomplete record, backlog,
    and academic history gap scenarios.
  - Adds 6 synthetic faculty accounts (FAC1001 - FAC1006) across Admin and
    Non-admin roles and multiple departments.
  - Marks every synthetic row with data_origin = "synthetic_demo".
  - Uses Node-compatible scrypt password hashes; NEVER stores plaintext passwords
    in CSV files or source code.
  - Safe to re-run (idempotent): skips existing IDs/record IDs and never
    overwrites existing user records.

Usage:
  DEMO_SEED_PASSWORD='your-dev-password' python3 backend/scripts/seed_demo_data.py
  # or:
  python3 backend/scripts/seed_demo_data.py --password 'your-dev-password'
  # If neither is provided, a random development password is generated and
  # printed once to stdout for your session.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import os
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
SYNTHETIC_ORIGIN = "synthetic_demo"
INITIAL_STUDENT_ID = "2710030001"

# Official KLH absolute grading scale (KLH_Document.pdf, Printed Page 16 / PDF Page 15).
KLH_GRADE_POINTS: Dict[str, int] = {
    "O": 10,
    "A+": 9,
    "A": 8,
    "B+": 7,
    "B": 6,
    "C": 5,
    "P": 4,
    "F": 0,
    "AB": 0,
}

TABLE_COLUMNS: Dict[str, List[str]] = {
    "students": [
        "student_id", "name", "email", "branch", "program", "semester",
        "section", "academic_year", "admission_year", "phone", "password_hash",
        "is_deleted", "data_origin", "created_at", "updated_at",
    ],
    "faculty": [
        "faculty_id", "name", "email", "department", "designation", "role",
        "password_hash", "is_deleted", "data_origin", "created_at", "updated_at",
    ],
    "attendance": [
        "record_id", "student_id", "semester", "course_code", "course_name",
        "classes_conducted", "classes_attended", "condonation_status", "remarks",
        "is_deleted", "data_origin", "updated_at",
    ],
    "grades": [
        "record_id", "student_id", "semester", "course_code", "course_name",
        "credits", "grade", "grade_points", "result_status", "exam_type",
        "is_deleted", "data_origin", "updated_at",
    ],
    "enrollments": [
        "record_id", "student_id", "semester", "course_code", "course_name",
        "credits", "course_type", "enrollment_status", "academic_year",
        "is_deleted", "data_origin", "updated_at",
    ],
    "academic_history": [
        "record_id", "student_id", "semester", "academic_year",
        "credits_registered", "credits_earned", "sgpa", "cgpa",
        "active_backlogs", "promotion_status", "remarks", "is_deleted",
        "data_origin", "updated_at",
    ],
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def hash_password_scrypt(plain_password: str) -> str:
    """
    Matches Node.js crypto.scryptSync(password, saltHex, 64) with default
    N=16384, r=8, p=1 and UTF-8 hex salt string so server/auth/security.ts
    verifies hashes directly.
    """
    salt_hex = secrets.token_hex(16)
    derived = hashlib.scrypt(
        plain_password.encode("utf-8"),
        salt=salt_hex.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    ).hex()
    return f"scrypt${salt_hex}${derived}"


def read_csv_rows(table: str) -> List[Dict[str, str]]:
    path = DATA_DIR / f"{table}.csv"
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        return [dict(row) for row in reader]


def write_csv_rows(table: str, rows: List[Dict[str, str]]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = DATA_DIR / f"{table}.csv"
    cols = TABLE_COLUMNS[table]
    tmp_path = path.with_suffix(f".csv.{secrets.token_hex(4)}.tmp")
    with tmp_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({c: row.get(c, "") for c in cols})
    os.replace(tmp_path, path)


def result_for_grade(grade: str) -> str:
    g = grade.strip().upper()
    if g == "":
        return ""
    if g == "F":
        return "Fail"
    if g == "AB":
        return "Absent"
    if g == "DT":
        return "Detained"
    return "Pass"


def build_grade_row(
    rec_id: str,
    sid: str,
    sem: str,
    code: str,
    name: str,
    credits: int,
    grade: str,
    exam_type: str = "Regular",
    result_override: str | None = None,
    ts: str = "",
) -> Dict[str, str]:
    g = grade.strip().upper()
    if g == "":
        pts = ""
        res = "" if result_override is None else result_override
    elif g == "DT":
        pts = ""
        res = "Detained" if result_override is None else result_override
    else:
        if g not in KLH_GRADE_POINTS:
            raise ValueError(f"Unsupported KLH grade '{grade}' for {sid} {code}")
        pts = str(KLH_GRADE_POINTS[g])
        res = result_for_grade(g) if result_override is None else result_override
    return {
        "record_id": rec_id,
        "student_id": sid,
        "semester": sem,
        "course_code": code,
        "course_name": name,
        "credits": str(credits),
        "grade": g,
        "grade_points": pts,
        "result_status": res,
        "exam_type": exam_type,
        "is_deleted": "false",
        "data_origin": SYNTHETIC_ORIGIN,
        "updated_at": ts,
    }


def compute_history_from_grades(
    sid: str,
    grade_rows: List[Dict[str, str]],
    sem_years: Dict[str, str],
    skip_semesters: set[str] | None = None,
    remarks_by_sem: Dict[str, str] | None = None,
    ts: str = "",
) -> List[Dict[str, str]]:
    """
    Computes mathematically consistent SGPA, CGPA, credits_registered,
    credits_earned, and active_backlogs directly from the student's grade rows.
    Skips semesters explicitly listed in skip_semesters to model real data gaps.
    """
    skip_semesters = skip_semesters or set()
    remarks_by_sem = remarks_by_sem or {}
    by_sem: Dict[str, List[Dict[str, str]]] = {}
    for g in grade_rows:
        if g["student_id"] != sid:
            continue
        by_sem.setdefault(g["semester"], []).append(g)

    history: List[Dict[str, str]] = []
    cum_points = 0.0
    cum_graded_credits = 0.0
    # Track latest outcome per course code to count active backlogs accurately.
    course_outcome: Dict[str, str] = {}

    for sem in sorted(by_sem.keys(), key=lambda x: int(x)):
        rows = by_sem[sem]
        sem_reg = 0
        sem_earned = 0
        sem_points = 0.0
        sem_graded_credits = 0.0
        has_missing = False

        for r in rows:
            c = int(r["credits"])
            sem_reg += c
            grade = r["grade"]
            pts_str = r["grade_points"]
            if grade == "" and pts_str == "":
                has_missing = True
                continue
            course_outcome[r["course_code"]] = grade
            if grade not in ("F", "AB", "DT", ""):
                sem_earned += c
            if pts_str != "":
                sem_graded_credits += c
                sem_points += c * float(pts_str)
                cum_graded_credits += c
                cum_points += c * float(pts_str)

        if sem in skip_semesters:
            continue

        sgpa = f"{sem_points / sem_graded_credits:.2f}" if sem_graded_credits > 0 else ""
        cgpa = f"{cum_points / cum_graded_credits:.2f}" if cum_graded_credits > 0 else ""
        active_backlogs = sum(1 for v in course_outcome.values() if v in ("F", "AB", "DT"))
        if has_missing:
            promo = "Pending Results"
        elif active_backlogs > 0:
            promo = "Course-based progression (backlog present)"
        else:
            promo = "Promoted"

        history.append({
            "record_id": f"DEMO-HST-{sid[-4:]}-S{sem}",
            "student_id": sid,
            "semester": sem,
            "academic_year": sem_years.get(sem, "2025-26"),
            "credits_registered": str(sem_reg),
            "credits_earned": str(sem_earned),
            "sgpa": sgpa,
            "cgpa": cgpa,
            "active_backlogs": str(active_backlogs),
            "promotion_status": promo,
            "remarks": remarks_by_sem.get(sem, "Synthetic demonstration record"),
            "is_deleted": "false",
            "data_origin": SYNTHETIC_ORIGIN,
            "updated_at": ts,
        })
    return history


def build_synthetic_dataset(demo_password: str, ts: str) -> Tuple[
    List[Dict[str, str]],
    List[Dict[str, str]],
    List[Dict[str, str]],
    List[Dict[str, str]],
    List[Dict[str, str]],
    List[Dict[str, str]],
]:
    # --- 14 Synthetic Students (2710030001 is intentionally NOT touched) ---
    student_specs = [
        ("2710030002", "Aarav Rao (Demo)", "Artificial Intelligence and Data Science", "B.Tech.", "4", "A", "2025-26", "2024"),
        ("2710030003", "Diya Nair (Demo)", "Artificial Intelligence and Data Science", "B.Tech.", "4", "B", "2025-26", "2024"),
        ("2710030004", "Rohan Kulkarni (Demo)", "Computer Science and Engineering", "B.Tech.", "4", "A", "2025-26", "2024"),
        ("2710030005", "Ananya Reddy (Demo)", "Artificial Intelligence and Data Science", "B.Tech.", "4", "C", "2025-26", "2024"),
        ("2710030006", "Kabir Mehta (Demo)", "Data Science", "B.Tech.", "3", "A", "2025-26", "2024"),
        ("2710030007", "Meera Joshi (Demo)", "Electronics and Communication Engineering", "B.Tech.", "3", "B", "2025-26", "2024"),
        ("2710030008", "Vikram Desai (Demo)", "Computer Science and Engineering", "B.Tech.", "4", "B", "2025-26", "2024"),
        ("2710030009", "Saanvi Patel (Demo)", "Artificial Intelligence and Data Science", "B.Tech.", "1", "A", "2025-26", "2025"),
        ("2710030010", "Arjun Verma (Demo)", "Computer Science and Engineering", "B.Tech.", "4", "C", "2025-26", "2024"),
        ("2710030011", "Priya Iyer (Demo)", "Artificial Intelligence and Data Science", "B.Tech.", "6", "A", "2025-26", "2023"),
        ("2710030012", "Karthik Menon (Demo)", "Data Science", "B.Tech.", "4", "A", "2025-26", "2024"),
        ("2710030013", "Neha Kapoor (Demo)", "Electronics and Communication Engineering", "B.Tech.", "4", "B", "2025-26", "2024"),
        ("2710030014", "Siddharth Gupta (Demo)", "Artificial Intelligence and Data Science", "B.Tech.", "4", "B", "2025-26", "2024"),
        ("2710030015", "Tanvi Sharma (Demo)", "Computer Science and Engineering", "B.Tech.", "4", "A", "2025-26", "2024"),
    ]

    students: List[Dict[str, str]] = []
    for sid, name, branch, program, sem, sec, ay, adm in student_specs:
        students.append({
            "student_id": sid,
            "name": name,
            "email": f"{sid}@klh-demo.example",
            "branch": branch,
            "program": program,
            "semester": sem,
            "section": sec,
            "academic_year": ay,
            "admission_year": adm,
            "phone": f"555-01{sid[-2:]}",
            "password_hash": hash_password_scrypt(demo_password),
            "is_deleted": "false",
            "data_origin": SYNTHETIC_ORIGIN,
            "created_at": ts,
            "updated_at": ts,
        })

    # --- 6 Synthetic Faculty Accounts (FAC1001 - FAC1006) ---
    faculty_specs = [
        ("FAC1001", "Dr. Kavita Subramanian (Demo)", "Artificial Intelligence and Data Science", "Professor & Academic Coordinator", "admin"),
        ("FAC1002", "Dr. Rajeshwar Pillai (Demo)", "Artificial Intelligence and Data Science", "Associate Professor", "non_admin"),
        ("FAC1003", "Prof. Sneha Banerjee (Demo)", "Computer Science and Engineering", "Assistant Professor", "non_admin"),
        ("FAC1004", "Dr. Mohan Krishnan (Demo)", "Electronics and Communication Engineering", "Professor", "admin"),
        ("FAC1005", "Prof. Vivek Chaturvedi (Demo)", "Mathematics and Humanities", "Assistant Professor", "non_admin"),
        ("FAC1006", "Prof. Ishita Bose (Demo)", "Data Science", "Lecturer", "non_admin"),
    ]

    faculty: List[Dict[str, str]] = []
    for fid, name, dept, desig, role in faculty_specs:
        faculty.append({
            "faculty_id": fid,
            "name": name,
            "email": f"{fid.lower()}@klh-demo.example",
            "department": dept,
            "designation": desig,
            "role": role,
            "password_hash": hash_password_scrypt(demo_password),
            "is_deleted": "false",
            "data_origin": SYNTHETIC_ORIGIN,
            "created_at": ts,
            "updated_at": ts,
        })

    # Common course catalog slices (credit loads remain <= 30 per regular semester).
    sem1_courses = [
        ("25MT1101", "Linear Algebra and Calculus", 4, "BSC"),
        ("25CS1101", "Computational Thinking and Programming", 4, "ESC"),
        ("25PH1101", "Engineering Physics", 4, "BSC"),
        ("25EC1101", "Digital Logic Foundations", 3, "ESC"),
        ("25HS1101", "Professional Communication", 3, "HAS"),
        ("25SD1101", "Engineering Design Studio", 2, "SDC"),
    ]  # 20 credits
    sem2_courses = [
        ("25MT1201", "Probability and Statistics", 4, "BSC"),
        ("25CS1201", "Data Structures and Algorithms", 4, "PCC"),
        ("25AD1201", "Foundations of Data Science", 4, "PCC"),
        ("25CS1202", "Object-Oriented Programming", 3, "ESC"),
        ("25HS1201", "Design Thinking and Ethics", 3, "HAS"),
        ("25SD1202", "Python Programming Lab", 2, "SDC"),
    ]  # 20 credits
    sem3_courses = [
        ("25AD2101", "Database Management Systems", 4, "PCC"),
        ("25AD2102", "Operating Systems", 4, "PCC"),
        ("25AD2103", "Machine Learning Fundamentals", 4, "PCC"),
        ("25MT2101", "Discrete Mathematics", 4, "BSC"),
        ("25OE2101", "Environmental Sustainability", 3, "OEC"),
        ("25SD2101", "Full-Stack Engineering Skill Lab", 3, "SDC"),
    ]  # 22 credits
    sem4_courses = [
        ("25AD2201", "Deep Learning and Neural Networks", 4, "PCC"),
        ("25AD2202", "Computer Networks", 4, "PCC"),
        ("25AD2203", "Big Data Analytics", 4, "PCC"),
        ("25PE2201", "Natural Language Processing", 3, "PEC"),
        ("25HS2201", "Engineering Economics", 3, "HAS"),
        ("25SD2201", "Applied AI Project Lab", 4, "SDC"),
    ]  # 22 credits
    sem5_courses = [
        ("25AD3101", "Reinforcement Learning", 4, "PCC"),
        ("25AD3102", "Cloud Computing Architecture", 4, "PCC"),
        ("25PE3101", "Computer Vision", 3, "PEC"),
        ("25PE3102", "Information Retrieval Systems", 3, "PEC"),
        ("25OE3101", "Financial Analytics", 3, "OEC"),
        ("25PR3101", "Mini Project", 4, "PRI"),
    ]  # 21 credits
    sem6_courses = [
        ("25AD3201", "Generative AI Systems", 4, "PCC"),
        ("25AD3202", "MLOps and Model Deployment", 4, "PCC"),
        ("25PE3201", "AI Ethics and Governance", 3, "PEC"),
        ("25PE3202", "Distributed Systems", 3, "PEC"),
        ("25MN3201", "Minor Elective: Quantitative Finance", 4, "MIN"),
        ("25PR3201", "Capstone Design Phase I", 4, "PRI"),
    ]  # 22 credits

    sem_years = {
        "1": "2024-25",
        "2": "2024-25",
        "3": "2025-26",
        "4": "2025-26",
        "5": "2025-26",
        "6": "2025-26",
    }

    attendance: List[Dict[str, str]] = []
    grades: List[Dict[str, str]] = []
    enrollments: List[Dict[str, str]] = []
    history: List[Dict[str, str]] = []

    def add_att(sid: str, sem: str, courses: List[Tuple[str, str, int, str]], counts: List[Tuple[int, int]], condonation: str = "None", remark: str = ""):
        for (code, name, _cr, _t), (attended, conducted) in zip(courses, counts):
            attendance.append({
                "record_id": f"DEMO-ATT-{sid[-4:]}-S{sem}-{code}",
                "student_id": sid,
                "semester": sem,
                "course_code": code,
                "course_name": name,
                "classes_conducted": str(conducted),
                "classes_attended": str(attended),
                "condonation_status": condonation,
                "remarks": remark or "Synthetic demonstration record",
                "is_deleted": "false",
                "data_origin": SYNTHETIC_ORIGIN,
                "updated_at": ts,
            })

    def add_enr(sid: str, sem: str, courses: List[Tuple[str, str, int, str]], status: str = "Registered", ay: str = "2025-26"):
        for code, name, cr, ctype in courses:
            enrollments.append({
                "record_id": f"DEMO-ENR-{sid[-4:]}-S{sem}-{code}",
                "student_id": sid,
                "semester": sem,
                "course_code": code,
                "course_name": name,
                "credits": str(cr),
                "course_type": ctype,
                "enrollment_status": status,
                "academic_year": ay,
                "is_deleted": "false",
                "data_origin": SYNTHETIC_ORIGIN,
                "updated_at": ts,
            })

    def add_grades(sid: str, sem: str, courses: List[Tuple[str, str, int, str]], letters: List[str], exam_type: str = "Regular"):
        for (code, name, cr, _t), letter in zip(courses, letters):
            grades.append(build_grade_row(f"DEMO-GRD-{sid[-4:]}-S{sem}-{code}", sid, sem, code, name, cr, letter, exam_type=exam_type, ts=ts))

    # 2710030002: High-performing student (good attendance, strong grades, complete records)
    sid = "2710030002"
    add_grades(sid, "1", sem1_courses, ["O", "O", "A+", "O", "A+", "O"])
    add_grades(sid, "2", sem2_courses, ["O", "A+", "O", "O", "A+", "O"])
    add_grades(sid, "3", sem3_courses, ["O", "O", "O", "A+", "A+", "O"])
    add_enr(sid, "4", sem4_courses, "Registered")
    add_att(sid, "4", sem4_courses, [(38, 40), (39, 40), (37, 40), (28, 30), (29, 30), (38, 40)])
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030003: Attendance concern (below 85% documented threshold)
    sid = "2710030003"
    add_grades(sid, "1", sem1_courses, ["B+", "B", "B+", "B", "A", "B+"])
    add_grades(sid, "2", sem2_courses, ["B", "B+", "B", "B", "B+", "B+"])
    add_grades(sid, "3", sem3_courses, ["B", "C", "B", "B+", "B", "B+"])
    add_enr(sid, "4", sem4_courses, "Registered")
    add_att(sid, "4", sem4_courses, [(26, 40), (27, 40), (28, 40), (20, 30), (21, 30), (29, 40)], remark="Attendance below 85% minimum threshold (synthetic demo)")
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030004: Borderline attendance (slightly above 85% documented threshold)
    sid = "2710030004"
    add_grades(sid, "1", sem1_courses, ["A", "B+", "A", "B+", "A", "A"])
    add_grades(sid, "2", sem2_courses, ["B+", "A", "A", "B+", "A", "A"])
    add_grades(sid, "3", sem3_courses, ["A", "B+", "A", "A", "B+", "A"])
    add_enr(sid, "4", sem4_courses, "Registered")
    add_att(sid, "4", sem4_courses, [(35, 40), (34, 40), (35, 40), (26, 30), (26, 30), (34, 40)], remark="Borderline above 85% threshold (synthetic demo)")
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030005: Medical circumstances (low attendance + PENDING medical condonation application)
    sid = "2710030005"
    add_grades(sid, "1", sem1_courses, ["A", "A", "B+", "A", "A+", "A"])
    add_grades(sid, "2", sem2_courses, ["B+", "A", "A", "B+", "A", "A+"])
    add_grades(sid, "3", sem3_courses, ["B+", "B+", "A", "B+", "A", "A"])
    add_enr(sid, "4", sem4_courses, "Registered")
    add_att(
        sid,
        "4",
        sem4_courses,
        [(31, 40), (30, 40), (31, 40), (23, 30), (23, 30), (32, 40)],
        condonation="Pending Medical Review",
        remark="Medical condonation application submitted; status is PENDING approval (not yet approved)",
    )
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030006: Incomplete records (attendance available, some grades intentionally missing/blank)
    sid = "2710030006"
    add_grades(sid, "1", sem1_courses, ["B+", "A", "B+", "B", "A", "A"])
    add_grades(sid, "2", sem2_courses, ["B+", "", "A", "", "B+", "A"])  # 2 missing grades
    add_enr(sid, "3", sem3_courses, "Registered")
    add_att(sid, "3", sem3_courses, [(36, 40), (35, 40), (34, 40), (37, 40), (28, 30), (36, 40)])
    history.extend(compute_history_from_grades(sid, grades, sem_years, remarks_by_sem={"2": "Two course grades not yet published (synthetic demo)"}, ts=ts))

    # 2710030007: Academic difficulty (low grades C/P/F and incomplete course history)
    sid = "2710030007"
    add_grades(sid, "1", sem1_courses, ["P", "C", "F", "P", "B", "C"])
    add_grades(sid, "2", sem2_courses, ["C", "P", "P", "F", "B", "C"])
    add_enr(sid, "3", sem3_courses, "Registered")
    add_att(sid, "3", sem3_courses, [(29, 40), (30, 40), (28, 40), (31, 40), (23, 30), (30, 40)])
    history.extend(compute_history_from_grades(sid, grades, sem_years, skip_semesters={"2"}, remarks_by_sem={"1": "Academic difficulty scenario (synthetic demo)"}, ts=ts))

    # 2710030008: Consistent performer (good attendance, average-to-good grades)
    sid = "2710030008"
    add_grades(sid, "1", sem1_courses, ["A", "B+", "A", "B+", "A", "A"])
    add_grades(sid, "2", sem2_courses, ["B+", "A", "B+", "A", "B+", "A"])
    add_grades(sid, "3", sem3_courses, ["A", "B+", "A", "B+", "A", "A"])
    add_enr(sid, "4", sem4_courses, "Registered")
    add_att(sid, "4", sem4_courses, [(36, 40), (37, 40), (35, 40), (27, 30), (28, 30), (36, 40)])
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030009: Newly enrolled (Sem 1 only; no completed grades or academic history yet)
    sid = "2710030009"
    add_enr(sid, "1", sem1_courses, "Registered", ay="2025-26")
    add_att(sid, "1", sem1_courses, [(19, 20), (18, 20), (19, 20), (14, 15), (15, 15), (10, 10)], remark="Newly enrolled Sem 1 student (synthetic demo)")

    # 2710030010: Backlog scenario (previous unsuccessful F course + active re-registration)
    sid = "2710030010"
    add_grades(sid, "1", sem1_courses, ["B+", "A", "B", "B+", "A", "A"])
    add_grades(sid, "2", sem2_courses, ["B", "F", "B+", "B", "A", "B+"])  # F in 25CS1201
    add_grades(sid, "3", sem3_courses, ["B+", "B", "B+", "B", "A", "B+"])
    add_enr(sid, "4", sem4_courses, "Registered")
    # Re-registered backlog course in Sem 4 (total 22 + 4 = 26 credits <= 30 documented max).
    enrollments.append({
        "record_id": f"DEMO-ENR-{sid[-4:]}-S4-25CS1201-BK",
        "student_id": sid,
        "semester": "4",
        "course_code": "25CS1201",
        "course_name": "Data Structures and Algorithms (Backlog Re-registration)",
        "credits": "4",
        "course_type": "Core",
        "enrollment_status": "Registered",
        "academic_year": "2025-26",
        "is_deleted": "false",
        "data_origin": SYNTHETIC_ORIGIN,
        "updated_at": ts,
    })
    add_att(sid, "4", sem4_courses, [(35, 40), (34, 40), (36, 40), (26, 30), (27, 30), (35, 40)])
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030011: Credit accumulation (Sem 6; 5 completed semesters + ongoing Sem 6)
    sid = "2710030011"
    add_grades(sid, "1", sem1_courses, ["A+", "O", "A", "A+", "A+", "O"])
    add_grades(sid, "2", sem2_courses, ["A+", "A+", "O", "A", "A+", "O"])
    add_grades(sid, "3", sem3_courses, ["A+", "A+", "O", "A", "O", "A+"])
    add_grades(sid, "4", sem4_courses, ["O", "A+", "A+", "O", "A", "O"])
    add_grades(sid, "5", sem5_courses, ["A+", "O", "A+", "A+", "O", "O"])
    add_enr(sid, "6", sem6_courses, "Registered")
    add_att(sid, "6", sem6_courses, [(38, 40), (37, 40), (28, 30), (29, 30), (36, 40), (39, 40)])
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030012: Missing attendance (profile, grades, enrollments, history exist; NO attendance rows)
    sid = "2710030012"
    add_grades(sid, "1", sem1_courses, ["A", "A", "B+", "A", "A+", "A"])
    add_grades(sid, "2", sem2_courses, ["A", "B+", "A", "A", "B+", "A"])
    add_grades(sid, "3", sem3_courses, ["B+", "A", "A", "B+", "A", "A"])
    add_enr(sid, "4", sem4_courses, "Registered")
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030013: Incomplete enrollment (profile + past grades/history exist; NO current enrollment rows)
    sid = "2710030013"
    add_grades(sid, "1", sem1_courses, ["B+", "A", "B+", "B+", "A", "A"])
    add_grades(sid, "2", sem2_courses, ["A", "B+", "B+", "A", "A", "B+"])
    add_grades(sid, "3", sem3_courses, ["B+", "B+", "A", "B+", "A", "A"])
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    # 2710030014: Academic history gap (Sem 1 & Sem 3 history exist; Sem 2 history intentionally missing)
    sid = "2710030014"
    add_grades(sid, "1", sem1_courses, ["A", "A+", "A", "B+", "A", "A"])
    add_grades(sid, "2", sem2_courses, ["A", "A", "B+", "A", "A", "A"])
    add_grades(sid, "3", sem3_courses, ["A+", "A", "A", "A", "B+", "A"])
    add_enr(sid, "4", sem4_courses, "Registered")
    add_att(sid, "4", sem4_courses, [(36, 40), (35, 40), (34, 40), (27, 30), (26, 30), (35, 40)])
    history.extend(
        compute_history_from_grades(
            sid,
            grades,
            sem_years,
            skip_semesters={"2"},
            remarks_by_sem={"3": "Semester 2 summary row intentionally missing (synthetic demo gap)"},
            ts=ts,
        )
    )

    # 2710030015: Mixed performance (widely varying grades and attendance across courses)
    sid = "2710030015"
    add_grades(sid, "1", sem1_courses, ["O", "B+", "C", "A", "A+", "B"])
    add_grades(sid, "2", sem2_courses, ["A+", "C", "O", "F", "A", "B+"])
    add_grades(sid, "3", sem3_courses, ["A", "B", "O", "P", "A+", "B+"])
    add_enr(sid, "4", sem4_courses, "Registered")
    add_att(sid, "4", sem4_courses, [(38, 40), (28, 40), (36, 40), (21, 30), (27, 30), (34, 40)], remark="Mixed attendance across courses (synthetic demo)")
    history.extend(compute_history_from_grades(sid, grades, sem_years, ts=ts))

    return students, faculty, attendance, grades, enrollments, history


def merge_idempotent(
    existing: List[Dict[str, str]],
    incoming: List[Dict[str, str]],
    pk_col: str,
) -> Tuple[List[Dict[str, str]], int]:
    seen = {row.get(pk_col, "") for row in existing}
    added = 0
    merged = list(existing)
    for row in incoming:
        key = row.get(pk_col, "")
        if key and key not in seen:
            merged.append(row)
            seen.add(key)
            added += 1
    return merged, added


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed synthetic KLH demo accounts and records safely.")
    parser.add_argument(
        "--password",
        help="Development password to hash for synthetic demo accounts (defaults to DEMO_SEED_PASSWORD env var or generated random password).",
    )
    args = parser.parse_args()

    demo_password = args.password or os.environ.get("DEMO_SEED_PASSWORD", "").strip()
    generated_once = False
    if not demo_password:
        demo_password = secrets.token_urlsafe(12)
        generated_once = True
    if len(demo_password) < 8:
        raise SystemExit("Error: Demo password must be at least 8 characters long.")

    ts = now_iso()
    s_in, f_in, a_in, g_in, e_in, h_in = build_synthetic_dataset(demo_password, ts)

    # Ensure initial blank student 2710030001 exists and is never overwritten.
    existing_students = read_csv_rows("students")
    if not any(r.get("student_id") == INITIAL_STUDENT_ID for r in existing_students):
        existing_students.insert(
            0,
            {
                "student_id": INITIAL_STUDENT_ID,
                "name": "",
                "email": "",
                "branch": "",
                "program": "",
                "semester": "",
                "section": "",
                "academic_year": "",
                "admission_year": "",
                "phone": "",
                "password_hash": "",
                "is_deleted": "false",
                "data_origin": "initial_blank",
                "created_at": ts,
                "updated_at": ts,
            },
        )

    existing_faculty = read_csv_rows("faculty")
    existing_att = read_csv_rows("attendance")
    existing_grd = read_csv_rows("grades")
    existing_enr = read_csv_rows("enrollments")
    existing_hst = read_csv_rows("academic_history")

    students_out, n_s = merge_idempotent(existing_students, s_in, "student_id")
    faculty_out, n_f = merge_idempotent(existing_faculty, f_in, "faculty_id")
    att_out, n_a = merge_idempotent(existing_att, a_in, "record_id")
    grd_out, n_g = merge_idempotent(existing_grd, g_in, "record_id")
    enr_out, n_e = merge_idempotent(existing_enr, e_in, "record_id")
    hst_out, n_h = merge_idempotent(existing_hst, h_in, "record_id")

    write_csv_rows("students", students_out)
    write_csv_rows("faculty", faculty_out)
    write_csv_rows("attendance", att_out)
    write_csv_rows("grades", grd_out)
    write_csv_rows("enrollments", enr_out)
    write_csv_rows("academic_history", hst_out)

    print("Synthetic demonstration seed complete (idempotent, existing records preserved).")
    print(f"  Added students:         {n_s} (total: {len(students_out)})")
    print(f"  Added faculty:          {n_f} (total: {len(faculty_out)})")
    print(f"  Added attendance rows:  {n_a} (total: {len(att_out)})")
    print(f"  Added grade rows:       {n_g} (total: {len(grd_out)})")
    print(f"  Added enrollment rows:  {n_e} (total: {len(enr_out)})")
    print(f"  Added history rows:     {n_h} (total: {len(hst_out)})")
    print(f"  Initial student {INITIAL_STUDENT_ID} preserved untouched.")
    if generated_once:
        print(f"\nGenerated one-time dev password (stored ONLY as scrypt hashes): {demo_password}")


if __name__ == "__main__":
    main()

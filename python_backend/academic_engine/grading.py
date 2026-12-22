"""Deterministic weighted GPA calculation from real grades.csv rows."""

from typing import List, Dict, Any


def compute_weighted_gpa(grade_rows: List[Dict[str, str]]) -> Dict[str, Any]:
    """Compute weighted grade-point average from recorded credits and grade points."""
    if not grade_rows:
        return {
            "status": "missing_record",
            "message": "No grade records available for this student ID.",
            "weighted_gpa": None,
            "credits_counted": 0.0,
        }

    total_credits = 0.0
    weighted_sum = 0.0
    missing_courses = []

    for row in grade_rows:
        try:
            credits = float(row.get("credits", ""))
            points = float(row.get("grade_points", ""))
        except ValueError:
            missing_courses.append(row.get("course_code") or "Unknown")
            continue
        if credits <= 0:
            missing_courses.append(row.get("course_code") or "Unknown")
            continue
        total_credits += credits
        weighted_sum += credits * points

    return {
        "status": "calculated" if total_credits > 0 else "missing_record",
        "credits_counted": round(total_credits, 2),
        "weighted_points": round(weighted_sum, 2),
        "weighted_gpa": round(weighted_sum / total_credits, 2) if total_credits > 0 else None,
        "missing_grade_points": missing_courses,
    }

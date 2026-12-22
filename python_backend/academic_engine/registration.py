"""Course registration credit-load calculator from real enrollments.csv rows."""

from typing import List, Dict, Any


def compute_registered_credits(enrollments: List[Dict[str, str]]) -> Dict[str, Any]:
    """Sum active (non-dropped) registered credits without inventing university limits."""
    if not enrollments:
        return {
            "status": "missing_record",
            "message": "No course enrollments recorded for this student ID.",
            "active_credits": 0.0,
            "active_courses": 0,
        }

    active_credits = 0.0
    active_courses = 0
    for row in enrollments:
        status = row.get("enrollment_status", "").lower()
        if "dropped" in status or "withdrawn" in status:
            continue
        try:
            credits = float(row.get("credits", 0))
        except ValueError:
            credits = 0.0
        active_credits += credits
        active_courses += 1

    return {
        "status": "calculated",
        "active_courses": active_courses,
        "active_credits": round(active_credits, 2),
        "note": "Compare active credits against limits cited from KLH_Document.pdf.",
    }

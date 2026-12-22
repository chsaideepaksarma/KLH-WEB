"""Examination rules helper summarizing recorded backlogs and result flags."""

from typing import List, Dict, Any


def summarize_examination_status(
    grades: List[Dict[str, str]],
    academic_history: List[Dict[str, str]],
) -> Dict[str, Any]:
    """Report recorded non-pass rows and backlog counts alongside retrieved document evidence."""
    non_pass = [
        row.get("course_code", "Unknown")
        for row in grades
        if any(k in (row.get("result_status", "") + " " + row.get("grade", "")).lower()
               for k in ("fail", "detained", "absent", "arrear", "backlog"))
    ]
    latest = academic_history[-1] if academic_history else None
    return {
        "status": "calculated" if (grades or academic_history) else "missing_record",
        "total_grade_rows": len(grades),
        "flagged_non_pass_courses": non_pass,
        "latest_active_backlogs": latest.get("active_backlogs") if latest else None,
        "note": "Eligibility for supplementary, betterment, or revaluation must cite KLH_Document.pdf.",
    }

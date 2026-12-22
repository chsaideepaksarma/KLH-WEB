"""Branch-change eligibility record reader."""

from typing import List, Dict, Any


def summarize_branch_change_inputs(
    student_profile: Dict[str, str],
    academic_history: List[Dict[str, str]],
) -> Dict[str, Any]:
    """Gather current branch, semester, and CGPA to compare against KLH_Document.pdf rules."""
    latest = academic_history[-1] if academic_history else {}
    branch = student_profile.get("branch") or None
    cgpa = latest.get("cgpa") or None
    return {
        "status": "calculated" if (branch and cgpa) else "missing_record",
        "current_branch": branch,
        "current_semester": student_profile.get("semester") or latest.get("semester") or None,
        "latest_cgpa": cgpa,
        "active_backlogs": latest.get("active_backlogs") or None,
        "note": "Eligibility thresholds and effective semester must come from KLH_Document.pdf.",
    }

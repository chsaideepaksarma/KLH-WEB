"""Minor, Double Major, and Honours degree record helper."""

from typing import List, Dict, Any


def summarize_degree_progress(academic_history: List[Dict[str, str]]) -> Dict[str, Any]:
    """Collect latest recorded CGPA, earned credits, and backlog count for degree-rule comparison."""
    if not academic_history:
        return {
            "status": "missing_record",
            "message": "No academic history available to evaluate Minor, Double Major, or Honours eligibility.",
            "latest_cgpa": None,
            "credits_earned": None,
            "active_backlogs": None,
        }

    latest = academic_history[-1]
    return {
        "status": "calculated",
        "latest_semester": latest.get("semester") or None,
        "latest_cgpa": latest.get("cgpa") or None,
        "credits_earned": latest.get("credits_earned") or None,
        "active_backlogs": latest.get("active_backlogs") or None,
        "note": "Credit requirements must be cited strictly from KLH_Document.pdf.",
    }

"""Attendance percentage calculations from real attendance.csv rows."""

from typing import List, Dict, Any


def compute_attendance_summary(records: List[Dict[str, str]]) -> Dict[str, Any]:
    """Return course-wise and overall attendance percentages without guessing thresholds."""
    if not records:
        return {
            "status": "missing_record",
            "message": "No attendance records available for this student ID.",
            "courses": [],
            "overall_percentage": None,
        }

    total_conducted = 0
    total_attended = 0
    courses = []

    for row in records:
        try:
            conducted = float(row.get("classes_conducted", 0))
            attended = float(row.get("classes_attended", 0))
        except ValueError:
            continue
        if conducted <= 0 or attended < 0:
            continue
        pct = round((attended / conducted) * 100.0, 2)
        total_conducted += conducted
        total_attended += attended
        courses.append({
            "course_code": row.get("course_code", ""),
            "course_name": row.get("course_name", ""),
            "conducted": conducted,
            "attended": attended,
            "percentage": pct,
        })

    if total_conducted <= 0:
        return {
            "status": "missing_record",
            "message": "Attendance rows lack valid numeric classes conducted/attended values.",
            "courses": [],
            "overall_percentage": None,
        }

    return {
        "status": "calculated",
        "total_conducted": total_conducted,
        "total_attended": total_attended,
        "overall_percentage": round((total_attended / total_conducted) * 100.0, 2),
        "courses": courses,
        "note": "Compare against the attendance threshold cited from KLH_Document.pdf.",
    }

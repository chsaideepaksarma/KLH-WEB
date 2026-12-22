#!/usr/bin/env python3
"""
Reset ONLY Disposable Synthetic Demonstration Data.

Safety guarantees:
  - Deletes ONLY rows marked data_origin == "synthetic_demo".
  - NEVER removes or modifies original student ID `2710030001`.
  - NEVER removes real/official records added through the Admin portal.
  - Requires explicit confirmation (--confirm-reset-demo OR typing RESET DEMO).
"""

from __future__ import annotations

import argparse
import csv
import os
import secrets
from pathlib import Path
from typing import Dict, List

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
SYNTHETIC_ORIGIN = "synthetic_demo"
INITIAL_STUDENT_ID = "2710030001"

TABLES = [
    "students",
    "faculty",
    "attendance",
    "grades",
    "enrollments",
    "academic_history",
]


def main() -> None:
    parser = argparse.ArgumentParser(description="Remove synthetic demonstration rows only.")
    parser.add_argument(
        "--confirm-reset-demo",
        action="store_true",
        help="Confirm removal of all rows marked data_origin='synthetic_demo'.",
    )
    args = parser.parse_args()

    if not args.confirm_reset_demo:
        answer = input(
            "This removes all synthetic_demo rows while preserving 2710030001 and non-demo records.\n"
            "Type RESET DEMO to continue: "
        ).strip()
        if answer != "RESET DEMO":
            print("Aborted. No files were modified.")
            return

    for table in TABLES:
        path = DATA_DIR / f"{table}.csv"
        if not path.exists():
            continue
        with path.open("r", encoding="utf-8", newline="") as f:
            reader = csv.DictReader(f)
            fieldnames = list(reader.fieldnames or [])
            rows: List[Dict[str, str]] = [dict(r) for r in reader]

        kept: List[Dict[str, str]] = []
        removed = 0
        for row in rows:
            is_initial = table == "students" and row.get("student_id") == INITIAL_STUDENT_ID
            if not is_initial and row.get("data_origin") == SYNTHETIC_ORIGIN:
                removed += 1
            else:
                kept.append(row)

        if removed > 0 and fieldnames:
            tmp_path = path.with_suffix(f".csv.{secrets.token_hex(4)}.tmp")
            with tmp_path.open("w", encoding="utf-8", newline="") as f:
                writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
                writer.writeheader()
                for r in kept:
                    writer.writerow(r)
            os.replace(tmp_path, path)
        print(f"  {table}.csv: removed {removed} synthetic row(s), kept {len(kept)}.")


if __name__ == "__main__":
    main()

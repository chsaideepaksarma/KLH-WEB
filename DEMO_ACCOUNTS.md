# Synthetic Demonstration Accounts & Test Matrix

All accounts listed below (except the preserved blank initial student `2710030001`) are **synthetic demonstration records** marked with `data_origin = "synthetic_demo"` in the CSV dataset. They contain no real student or faculty information.

## Credential Setup (Development Only)

No plaintext passwords are stored in CSV files, displayed in the portal UI, or committed to this file. Passwords are stored exclusively as salted `scrypt` hashes (`scrypt$<saltHex>$<derivedHex>`).

To seed or verify accounts locally:

```bash
DEMO_SEED_PASSWORD='your-dev-password' python3 backend/scripts/seed_demo_data.py
```

Running the seed script again is safe and idempotent — existing IDs and `2710030001` are never overwritten or duplicated.

To remove **only** synthetic demonstration rows (preserving `2710030001` and any manually entered records):

```bash
python3 backend/scripts/reset_demo_data.py --confirm-reset-demo
```

---

## Student Accounts (`students.csv`)

| Student ID | Name | Branch / Sem | Scenario | Expected Behavior |
|---|---|---|---|---|
| `2710030001` | *(blank)* | *(blank)* | Original initial student | Preserved untouched; all unknown fields stay blank |
| `2710030002` | Aarav Rao (Demo) | AI & DS / Sem 4 | High-performing | 92–98% attendance, strong O/A+ grades, complete records |
| `2710030003` | Diya Nair (Demo) | AI & DS / Sem 4 | Attendance concern | 65–72% attendance (below 85% minimum threshold) |
| `2710030004` | Rohan Kulkarni (Demo) | CSE / Sem 4 | Borderline attendance | 85–88% attendance (slightly above 85% threshold) |
| `2710030005` | Ananya Reddy (Demo) | AI & DS / Sem 4 | Medical circumstances | 75–80% attendance, `Pending Medical Review` condonation (not approved) |
| `2710030006` | Kabir Mehta (Demo) | Data Science / Sem 3 | Incomplete records | Attendance present; 2 Sem 2 grades intentionally blank/missing |
| `2710030007` | Meera Joshi (Demo) | ECE / Sem 3 | Academic difficulty | Low grades (C/P/F) and Sem 2 history omitted |
| `2710030008` | Vikram Desai (Demo) | CSE / Sem 4 | Consistent performer | 88–93% attendance, steady A/B+ grades |
| `2710030009` | Saanvi Patel (Demo) | AI & DS / Sem 1 | Newly enrolled | Current Sem 1 enrollments & attendance only; no grades/history yet |
| `2710030010` | Arjun Verma (Demo) | CSE / Sem 4 | Backlog scenario | Prior `F` in `25CS1201` + current Sem 4 re-registration (26 credits) |
| `2710030011` | Priya Iyer (Demo) | AI & DS / Sem 6 | Credit accumulation | 5 completed semesters + Sem 6 enrollments |
| `2710030012` | Karthik Menon (Demo) | Data Science / Sem 4 | Missing attendance | Grades/enrollments/history exist; zero attendance rows |
| `2710030013` | Neha Kapoor (Demo) | ECE / Sem 4 | Incomplete enrollment | Profile & past history exist; zero current enrollment rows |
| `2710030014` | Siddharth Gupta (Demo) | AI & DS / Sem 4 | Academic history gap | Sem 1 & Sem 3 history exist; Sem 2 summary intentionally missing |
| `2710030015` | Tanvi Sharma (Demo) | CSE / Sem 4 | Mixed performance | Varied grades (O–F) and attendance (70–95%) across courses |

---

## Faculty Accounts (`faculty.csv`)

| Faculty ID | Name | Department | Role | Expected Permission Behavior |
|---|---|---|---|---|
| `FAC1001` | Dr. Kavita Subramanian (Demo) | AI & Data Science | `admin` (Admin Faculty) | Full student/faculty CRUD, role assignment, audit log, document index |
| `FAC1002` | Dr. Rajeshwar Pillai (Demo) | AI & Data Science | `non_admin` | Read-only student search & record viewing; blocked from all mutations |
| `FAC1003` | Prof. Sneha Banerjee (Demo) | CSE | `non_admin` | Read-only cross-department student viewing; blocked from all mutations |
| `FAC1004` | Dr. Mohan Krishnan (Demo) | ECE | `admin` (Admin Faculty) | Full administrative operations & user management |
| `FAC1005` | Prof. Vivek Chaturvedi (Demo) | Mathematics & Humanities | `non_admin` | Read-only profile and student record inspection |
| `FAC1006` | Prof. Ishita Bose (Demo) | Data Science | `non_admin` | Used to test unauthorized `403 Forbidden` responses on admin endpoints |

---

## Permission Matrix Summary

- **Student**: Read-only access to their own 5 tabs (`Students`, `Attendance`, `Grades`, `Enrollments`, `Academic History`) and AI Academic Advisor. Cannot access other students (`403`), faculty endpoints (`403`), or admin endpoints (`403`).
- **Non-admin Faculty**: Read-only student search/view and `/api/faculty/summary` (without admin-only counts or audit logs). Blocked from adding/editing/removing students, faculty, roles, or documents (`403`).
- **Admin Faculty**: Full CRUD on student records, student academic entries, faculty accounts, role assignment, audit logs, and document upload/index.

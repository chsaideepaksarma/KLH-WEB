/**
 * KLH Academic Rules Assistant — Express Server Entry Point (Port 3000).
 *
 * Serves both:
 *   1. Authenticated /api/* backend routes (CSV storage, RBAC, academic engine, RAG, Groq proxy)
 *   2. Vite dev middleware in development / static dist/ assets in production
 *
 * Security notes:
 *   - CSV files under ./data/ are NEVER exposed directly via static routes.
 *   - Passwords are stored exclusively as scrypt hashes with random per-user salts.
 *   - User-supplied Groq API keys are never logged, cached, or written to disk.
 *   - Every protected mutation enforces role checks on the server.
 */

import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import multer from 'multer';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  type AuthedRequest,
  requireAdminFaculty,
  requireAuth,
  requireFaculty,
  resolveAuthorizedStudentId,
} from './server/auth/middleware.ts';
import {
  createSession,
  hashPassword,
  revokeSession,
  safeStringEquals,
  sanitizeCsvText,
  sanitizeId,
  validatePasswordStrength,
  verifyPassword,
} from './server/auth/security.ts';
import { ALLOWED_GROQ_MODELS, DEFAULT_GROQ_MODEL, validateGroqApiKey } from './server/rag/groqClient.ts';
import { runRagPipeline } from './server/rag/orchestrator.ts';
import {
  BUNDLED_KLH_PDF_URL,
  ensureBundledDocumentIndexed,
  indexUploadedPdf,
} from './server/rag/pdfIndexer.ts';
import {
  addAcademicHistoryRecord,
  addAttendanceRecord,
  addEnrollmentRecord,
  addGradeRecord,
  appendAuditLog,
  createFaculty,
  createStudent,
  deleteDocumentIndex,
  findFacultyById,
  findStudentById,
  generateRecordId,
  INITIAL_STUDENT_ID,
  initializeStorage,
  listAcademicHistoryByStudent,
  listAttendanceByStudent,
  listAuditLogs,
  listEnrollmentsByStudent,
  listFaculty,
  listGradesByStudent,
  listStudents,
  loadDocumentIndex,
  setFacultyDeleted,
  setStudentDeleted,
  toPublicFaculty,
  toPublicStudent,
  updateAcademicHistoryRecord,
  updateAttendanceRecord,
  updateEnrollmentRecord,
  updateFaculty,
  updateGradeRecord,
  updateStudent,
} from './server/storage/csvRepository.ts';
import type { AccountType, FacultyRole } from './server/types.ts';

// Ensure ./data/*.csv exists with ONLY the blank initial student 2710030001.
initializeStorage();

const app = express();
const PORT = 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Basic security headers (no X-Frame-Options because AI Studio embeds in an iframe).
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Configure in-memory PDF upload handler (25 MB limit, PDF only).
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      cb(new Error('Only PDF files are accepted.'));
      return;
    }
    cb(null, true);
  },
});

function hasConfiguredEnvAdmin(): boolean {
  const envPass = process.env.ADMIN_FACULTY_PASSWORD;
  return typeof envPass === 'string' && envPass.trim().length > 0;
}

function getEnvAdminId(): string {
  const envId = sanitizeId(process.env.ADMIN_FACULTY_ID);
  return envId || 'ADMIN001';
}

function needsFirstRunSetup(): boolean {
  if (hasConfiguredEnvAdmin()) {
    return false;
  }
  const activeAdmins = listFaculty(false).filter(
    (f) => f.role === 'admin' && f.password_hash && f.password_hash.trim().length > 0
  );
  return activeAdmins.length === 0;
}

function safeRecordAudit(
  req: AuthedRequest,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): void {
  if (!req.user) return;
  appendAuditLog({
    actor_id: req.user.userId,
    actor_type: req.user.accountType,
    actor_role: req.user.facultyRole || 'student',
    action: sanitizeCsvText(action),
    target_type: sanitizeCsvText(targetType),
    target_id: sanitizeCsvText(targetId),
    details: sanitizeCsvText(details),
  });
}

/* -------------------------------------------------------------------------- */
/* Auth & First-Run Setup Routes                                               */
/* -------------------------------------------------------------------------- */

app.get('/api/auth/status', (_req, res) => {
  const docIndex = loadDocumentIndex();
  const initialStudent = findStudentById(INITIAL_STUDENT_ID, true);
  res.json({
    needsSetup: needsFirstRunSetup(),
    envAdminConfigured: hasConfiguredEnvAdmin(),
    initialStudentId: INITIAL_STUDENT_ID,
    initialStudentHasPassword: Boolean(initialStudent?.password_hash?.trim()),
    document: docIndex ? docIndex.meta : null,
    allowedGroqModels: ALLOWED_GROQ_MODELS,
    defaultGroqModel: DEFAULT_GROQ_MODEL,
  });
});

/**
 * One-time first-run setup endpoint.
 * Lets the user claim the first Admin Faculty password (and optionally set an
 * initial password for student 2710030001) without any hardcoded plaintext
 * passwords. Locks permanently once an Admin Faculty exists or env var is set.
 */
app.post('/api/auth/setup', (req, res) => {
  if (!needsFirstRunSetup()) {
    res.status(409).json({
      error: 'Initial setup has already been completed. Please sign in with your account.',
    });
    return;
  }

  const facultyId = sanitizeId(req.body?.faculty_id);
  const name = sanitizeCsvText(req.body?.name);
  const email = sanitizeCsvText(req.body?.email);
  const department = sanitizeCsvText(req.body?.department);
  const designation = sanitizeCsvText(req.body?.designation);
  const password = String(req.body?.password ?? '');
  const studentPassword = String(req.body?.student_password ?? '');

  if (!facultyId || facultyId.length < 3) {
    res.status(400).json({ error: 'Faculty ID must be at least 3 alphanumeric characters.' });
    return;
  }
  if (!name) {
    res.status(400).json({ error: 'Faculty name is required.' });
    return;
  }
  const passError = validatePasswordStrength(password);
  if (passError) {
    res.status(400).json({ error: `Admin password: ${passError}` });
    return;
  }
  if (studentPassword.length > 0) {
    const stuErr = validatePasswordStrength(studentPassword);
    if (stuErr) {
      res.status(400).json({ error: `Initial student password: ${stuErr}` });
      return;
    }
  }

  const now = new Date().toISOString();
  const createdAdmin = createFaculty({
    faculty_id: facultyId,
    name,
    email,
    department,
    designation,
    role: 'admin',
    password_hash: hashPassword(password),
    is_deleted: 'false',
    created_at: now,
    updated_at: now,
  });

  appendAuditLog({
    actor_id: facultyId,
    actor_type: 'faculty',
    actor_role: 'admin',
    action: 'FIRST_RUN_SETUP',
    target_type: 'faculty',
    target_id: facultyId,
    details: 'Claimed initial Admin Faculty account.',
  });

  // Optionally set initial password for student 2710030001 (personal info stays blank!).
  if (studentPassword.length > 0 && findStudentById(INITIAL_STUDENT_ID)) {
    updateStudent(INITIAL_STUDENT_ID, {
      password_hash: hashPassword(studentPassword),
    });
    appendAuditLog({
      actor_id: facultyId,
      actor_type: 'faculty',
      actor_role: 'admin',
      action: 'SET_STUDENT_PASSWORD',
      target_type: 'student',
      target_id: INITIAL_STUDENT_ID,
      details: 'Set initial password for pre-seeded student ID during setup.',
    });
  }

  const token = createSession({
    userId: createdAdmin.faculty_id,
    accountType: 'faculty',
    facultyRole: 'admin',
    name: createdAdmin.name,
  });

  res.status(201).json({
    token,
    user: {
      userId: createdAdmin.faculty_id,
      accountType: 'faculty' as AccountType,
      facultyRole: 'admin' as FacultyRole,
      name: createdAdmin.name,
    },
  });
});

app.post('/api/auth/login', (req, res) => {
  const accountType = String(req.body?.account_type ?? '').trim();
  const userId = sanitizeId(req.body?.user_id);
  const password = String(req.body?.password ?? '');

  if (accountType !== 'student' && accountType !== 'faculty') {
    res.status(400).json({ error: 'Please select Student or Faculty login.' });
    return;
  }
  if (!userId || !password) {
    res.status(400).json({ error: 'User ID and password are required.' });
    return;
  }

  if (accountType === 'student') {
    const student = findStudentById(userId, false);
    if (!student || !student.password_hash || !verifyPassword(password, student.password_hash)) {
      res.status(401).json({ error: 'Invalid student ID or password.' });
      return;
    }

    const user = {
      userId: student.student_id,
      accountType: 'student' as AccountType,
      name: student.name || `Student ${student.student_id}`,
    };
    const token = createSession(user);
    res.json({ token, user });
    return;
  }

  // Faculty login: env-configured admin credentials always override fallback hash.
  if (hasConfiguredEnvAdmin() && userId === getEnvAdminId()) {
    const envPass = process.env.ADMIN_FACULTY_PASSWORD || '';
    if (safeStringEquals(password, envPass)) {
      const existing = findFacultyById(userId, false);
      const user = {
        userId,
        accountType: 'faculty' as AccountType,
        facultyRole: 'admin' as FacultyRole,
        name: existing?.name || 'Administrator Faculty',
      };
      const token = createSession(user);
      res.json({ token, user });
      return;
    }
    res.status(401).json({ error: 'Invalid faculty ID or password.' });
    return;
  }

  const faculty = findFacultyById(userId, false);
  if (!faculty || !faculty.password_hash || !verifyPassword(password, faculty.password_hash)) {
    res.status(401).json({ error: 'Invalid faculty ID or password.' });
    return;
  }

  const user = {
    userId: faculty.faculty_id,
    accountType: 'faculty' as AccountType,
    facultyRole: faculty.role === 'admin' ? ('admin' as FacultyRole) : ('non_admin' as FacultyRole),
    name: faculty.name || faculty.faculty_id,
  };
  const token = createSession(user);
  res.json({ token, user });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.authToken) {
    revokeSession(req.authToken);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

/* -------------------------------------------------------------------------- */
/* Student Self-Service Read-Only Routes                                       */
/* -------------------------------------------------------------------------- */

function buildStudentBundle(studentId: string) {
  const student = findStudentById(studentId, false);
  if (!student) return null;

  const attendance = listAttendanceByStudent(studentId, false).map((row) => {
    const conducted = Number(row.classes_conducted);
    const attended = Number(row.classes_attended);
    const percentage =
      Number.isFinite(conducted) && conducted > 0 && Number.isFinite(attended)
        ? Math.round((attended / conducted) * 10000) / 100
        : null;
    return { ...row, percentage };
  });

  const grades = listGradesByStudent(studentId, false);
  const enrollments = listEnrollmentsByStudent(studentId, false);
  const academic_history = listAcademicHistoryByStudent(studentId, false);

  return {
    student: toPublicStudent(student),
    attendance,
    grades,
    enrollments,
    academic_history,
  };
}

/**
 * Returns ONLY the authenticated student's own records.
 * Rejects any attempt to supply another student_id via query parameters.
 */
app.get('/api/student/me/overview', requireAuth, (req: AuthedRequest, res) => {
  if (req.user?.accountType !== 'student') {
    res.status(403).json({ error: 'Student account required.' });
    return;
  }

  const requestedId = typeof req.query.student_id === 'string' ? req.query.student_id : undefined;
  const authCheck = resolveAuthorizedStudentId(req.user, requestedId);
  if (!authCheck.studentId) {
    res.status(403).json({ error: authCheck.error });
    return;
  }

  const bundle = buildStudentBundle(authCheck.studentId);
  if (!bundle) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }
  res.json(bundle);
});

/* -------------------------------------------------------------------------- */
/* Faculty Read-Only Routes (Admin + Non-admin)                                */
/* -------------------------------------------------------------------------- */

app.get('/api/faculty/me', requireAuth, requireFaculty, (req: AuthedRequest, res) => {
  const faculty = findFacultyById(req.user!.userId, false);
  if (faculty) {
    res.json({ faculty: toPublicFaculty(faculty) });
    return;
  }
  // Support env-configured admin without a CSV row.
  res.json({
    faculty: {
      faculty_id: req.user!.userId,
      name: req.user!.name,
      email: '',
      department: '',
      designation: 'Environment Administrator',
      role: req.user!.facultyRole || 'admin',
      is_deleted: 'false',
      created_at: '',
      updated_at: '',
      has_password: true,
    },
  });
});

app.get('/api/faculty/summary', requireAuth, requireFaculty, (req: AuthedRequest, res) => {
  const activeStudents = listStudents(false);
  const docIndex = loadDocumentIndex();
  const isAdmin = req.user!.facultyRole === 'admin';

  let studentsWithAttendance = 0;
  let studentsWithGrades = 0;
  let studentsWithEnrollments = 0;
  let studentsWithProfiles = 0;

  for (const stu of activeStudents) {
    if (stu.name.trim() || stu.branch.trim() || stu.semester.trim()) {
      studentsWithProfiles += 1;
    }
    if (listAttendanceByStudent(stu.student_id, false).length > 0) {
      studentsWithAttendance += 1;
    }
    if (listGradesByStudent(stu.student_id, false).length > 0) {
      studentsWithGrades += 1;
    }
    if (listEnrollmentsByStudent(stu.student_id, false).length > 0) {
      studentsWithEnrollments += 1;
    }
  }

  res.json({
    role: req.user!.facultyRole || 'non_admin',
    active_student_count: activeStudents.length,
    students_with_profiles: studentsWithProfiles,
    students_with_attendance: studentsWithAttendance,
    students_with_grades: studentsWithGrades,
    students_with_enrollments: studentsWithEnrollments,
    document: docIndex ? docIndex.meta : null,
    // Admin-only summary fields (never sent to Non-admin Faculty)
    active_faculty_count: isAdmin ? listFaculty(false).length : null,
    recent_audit_logs: isAdmin ? listAuditLogs(8) : [],
  });
});

app.get('/api/faculty/students', requireAuth, requireFaculty, (req: AuthedRequest, res) => {
  const search = String(req.query.q ?? '').trim().toLowerCase();
  const includeDeleted =
    req.user!.facultyRole === 'admin' && req.query.include_deleted === 'true';

  const students = listStudents(includeDeleted)
    .filter((s) => {
      if (!search) return true;
      return (
        s.student_id.toLowerCase().includes(search) ||
        s.name.toLowerCase().includes(search) ||
        s.branch.toLowerCase().includes(search) ||
        s.email.toLowerCase().includes(search)
      );
    })
    .map(toPublicStudent);

  res.json({ students });
});

app.get(
  '/api/faculty/students/:studentId/records',
  requireAuth,
  requireFaculty,
  (req: AuthedRequest, res) => {
    const authCheck = resolveAuthorizedStudentId(req.user!, String(req.params.studentId));
    if (!authCheck.studentId) {
      res.status(400).json({ error: authCheck.error });
      return;
    }
    const bundle = buildStudentBundle(authCheck.studentId);
    if (!bundle) {
      res.status(404).json({ error: 'Student record not found (or has been removed).' });
      return;
    }
    res.json(bundle);
  }
);

/* -------------------------------------------------------------------------- */
/* Admin Faculty Management Routes (Strictly Admin Only)                       */
/* -------------------------------------------------------------------------- */

app.post('/api/admin/students', requireAuth, requireAdminFaculty, (req: AuthedRequest, res) => {
  const studentId = sanitizeId(req.body?.student_id);
  const password = String(req.body?.password ?? '');

  if (!studentId || studentId.length < 3) {
    res.status(400).json({ error: 'A valid student ID (at least 3 alphanumeric characters) is required.' });
    return;
  }
  if (password.length > 0) {
    const passErr = validatePasswordStrength(password);
    if (passErr) {
      res.status(400).json({ error: passErr });
      return;
    }
  }

  try {
    const now = new Date().toISOString();
    const created = createStudent({
      student_id: studentId,
      name: sanitizeCsvText(req.body?.name),
      email: sanitizeCsvText(req.body?.email),
      branch: sanitizeCsvText(req.body?.branch),
      program: sanitizeCsvText(req.body?.program),
      semester: sanitizeCsvText(req.body?.semester),
      section: sanitizeCsvText(req.body?.section),
      academic_year: sanitizeCsvText(req.body?.academic_year),
      admission_year: sanitizeCsvText(req.body?.admission_year),
      phone: sanitizeCsvText(req.body?.phone),
      password_hash: password ? hashPassword(password) : '',
      is_deleted: 'false',
      created_at: now,
      updated_at: now,
    });
    safeRecordAudit(req, 'ADD_STUDENT', 'student', studentId, `Added student ${studentId}.`);
    res.status(201).json({ student: toPublicStudent(created) });
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

app.patch(
  '/api/admin/students/:studentId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const studentId = sanitizeId(req.params.studentId);
    const existing = findStudentById(studentId, true);
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const updates: Record<string, string> = {};
    const editableFields = [
      'name',
      'email',
      'branch',
      'program',
      'semester',
      'section',
      'academic_year',
      'admission_year',
      'phone',
    ] as const;

    for (const field of editableFields) {
      if (field in (req.body || {})) {
        updates[field] = sanitizeCsvText(req.body[field]);
      }
    }

    if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
      const passErr = validatePasswordStrength(req.body.password);
      if (passErr) {
        res.status(400).json({ error: passErr });
        return;
      }
      updates.password_hash = hashPassword(req.body.password);
    }

    const updated = updateStudent(studentId, updates);
    safeRecordAudit(
      req,
      'UPDATE_STUDENT',
      'student',
      studentId,
      `Updated fields: ${Object.keys(updates).map((k) => (k === 'password_hash' ? 'password' : k)).join(', ') || 'none'}.`
    );
    res.json({ student: updated ? toPublicStudent(updated) : null });
  }
);

app.delete(
  '/api/admin/students/:studentId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const studentId = sanitizeId(req.params.studentId);
    const updated = setStudentDeleted(studentId, true);
    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    safeRecordAudit(req, 'REMOVE_STUDENT', 'student', studentId, 'Soft-deleted student record.');
    res.json({ student: toPublicStudent(updated) });
  }
);

app.post(
  '/api/admin/students/:studentId/restore',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const studentId = sanitizeId(req.params.studentId);
    const updated = setStudentDeleted(studentId, false);
    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    safeRecordAudit(req, 'RESTORE_STUDENT', 'student', studentId, 'Restored student record.');
    res.json({ student: toPublicStudent(updated) });
  }
);

/* --- Faculty CRUD --- */

app.get('/api/admin/faculty', requireAuth, requireAdminFaculty, (req: AuthedRequest, res) => {
  const includeDeleted = req.query.include_deleted === 'true';
  res.json({ faculty: listFaculty(includeDeleted).map(toPublicFaculty) });
});

app.post('/api/admin/faculty', requireAuth, requireAdminFaculty, (req: AuthedRequest, res) => {
  const facultyId = sanitizeId(req.body?.faculty_id);
  const name = sanitizeCsvText(req.body?.name);
  const role: FacultyRole = req.body?.role === 'admin' ? 'admin' : 'non_admin';
  const password = String(req.body?.password ?? '');

  if (!facultyId || facultyId.length < 3) {
    res.status(400).json({ error: 'A valid faculty ID (at least 3 alphanumeric characters) is required.' });
    return;
  }
  if (!name) {
    res.status(400).json({ error: 'Faculty name is required.' });
    return;
  }
  const passErr = validatePasswordStrength(password);
  if (passErr) {
    res.status(400).json({ error: passErr });
    return;
  }

  try {
    const now = new Date().toISOString();
    const created = createFaculty({
      faculty_id: facultyId,
      name,
      email: sanitizeCsvText(req.body?.email),
      department: sanitizeCsvText(req.body?.department),
      designation: sanitizeCsvText(req.body?.designation),
      role,
      password_hash: hashPassword(password),
      is_deleted: 'false',
      created_at: now,
      updated_at: now,
    });
    safeRecordAudit(req, 'ADD_FACULTY', 'faculty', facultyId, `Added faculty (${role}).`);
    res.status(201).json({ faculty: toPublicFaculty(created) });
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

app.patch(
  '/api/admin/faculty/:facultyId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const facultyId = sanitizeId(req.params.facultyId);
    const existing = findFacultyById(facultyId, true);
    if (!existing) {
      res.status(404).json({ error: 'Faculty record not found.' });
      return;
    }

    const updates: Record<string, string> = {};
    for (const field of ['name', 'email', 'department', 'designation'] as const) {
      if (field in (req.body || {})) {
        updates[field] = sanitizeCsvText(req.body[field]);
      }
    }

    if ('role' in (req.body || {})) {
      const nextRole: FacultyRole = req.body.role === 'admin' ? 'admin' : 'non_admin';
      if (existing.role === 'admin' && nextRole === 'non_admin') {
        const remainingAdmins = listFaculty(false).filter(
          (f) => f.role === 'admin' && f.faculty_id !== facultyId
        );
        if (remainingAdmins.length === 0 && !hasConfiguredEnvAdmin()) {
          res.status(400).json({ error: 'Cannot demote the last active Admin Faculty account.' });
          return;
        }
      }
      updates.role = nextRole;
    }

    if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
      const passErr = validatePasswordStrength(req.body.password);
      if (passErr) {
        res.status(400).json({ error: passErr });
        return;
      }
      updates.password_hash = hashPassword(req.body.password);
    }

    const updated = updateFaculty(facultyId, updates);
    safeRecordAudit(
      req,
      'UPDATE_FACULTY',
      'faculty',
      facultyId,
      `Updated fields: ${Object.keys(updates).map((k) => (k === 'password_hash' ? 'password' : k)).join(', ') || 'none'}.`
    );
    res.json({ faculty: updated ? toPublicFaculty(updated) : null });
  }
);

app.delete(
  '/api/admin/faculty/:facultyId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const facultyId = sanitizeId(req.params.facultyId);
    const existing = findFacultyById(facultyId, false);
    if (!existing) {
      res.status(404).json({ error: 'Faculty record not found.' });
      return;
    }
    if (existing.role === 'admin') {
      const remainingAdmins = listFaculty(false).filter(
        (f) => f.role === 'admin' && f.faculty_id !== facultyId
      );
      if (remainingAdmins.length === 0 && !hasConfiguredEnvAdmin()) {
        res.status(400).json({ error: 'Cannot remove the last active Admin Faculty account.' });
        return;
      }
    }

    const updated = setFacultyDeleted(facultyId, true);
    safeRecordAudit(req, 'REMOVE_FACULTY', 'faculty', facultyId, 'Soft-deleted faculty record.');
    res.json({ faculty: updated ? toPublicFaculty(updated) : null });
  }
);

app.post(
  '/api/admin/faculty/:facultyId/restore',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const facultyId = sanitizeId(req.params.facultyId);
    const updated = setFacultyDeleted(facultyId, false);
    if (!updated) {
      res.status(404).json({ error: 'Faculty record not found.' });
      return;
    }
    safeRecordAudit(req, 'RESTORE_FACULTY', 'faculty', facultyId, 'Restored faculty record.');
    res.json({ faculty: toPublicFaculty(updated) });
  }
);

/* --- Student Academic Data Entry (Admin Only) --- */

app.post(
  '/api/admin/students/:studentId/attendance',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const studentId = sanitizeId(req.params.studentId);
    if (!findStudentById(studentId, false)) {
      res.status(404).json({ error: 'Student ID not found.' });
      return;
    }
    const conducted = Number(req.body?.classes_conducted);
    const attended = Number(req.body?.classes_attended);
    if (!Number.isFinite(conducted) || conducted <= 0 || !Number.isFinite(attended) || attended < 0) {
      res.status(400).json({ error: 'Valid numeric classes conducted (> 0) and attended (>= 0) are required.' });
      return;
    }
    if (attended > conducted) {
      res.status(400).json({ error: 'Classes attended cannot exceed classes conducted.' });
      return;
    }

    const record = addAttendanceRecord({
      record_id: generateRecordId('ATT'),
      student_id: studentId,
      semester: sanitizeCsvText(req.body?.semester),
      course_code: sanitizeCsvText(req.body?.course_code),
      course_name: sanitizeCsvText(req.body?.course_name),
      classes_conducted: String(conducted),
      classes_attended: String(attended),
      condonation_status: sanitizeCsvText(req.body?.condonation_status || 'None'),
      remarks: sanitizeCsvText(req.body?.remarks),
      is_deleted: 'false',
      updated_at: new Date().toISOString(),
    });
    safeRecordAudit(req, 'ADD_ATTENDANCE', 'student', studentId, `Added attendance for ${record.course_code}.`);
    res.status(201).json({ record });
  }
);

app.delete(
  '/api/admin/attendance/:recordId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const updated = updateAttendanceRecord(String(req.params.recordId), { is_deleted: 'true' });
    if (!updated) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    safeRecordAudit(req, 'REMOVE_ATTENDANCE', 'attendance', updated.record_id, `Soft-deleted for ${updated.student_id}.`);
    res.json({ ok: true });
  }
);

app.post(
  '/api/admin/students/:studentId/grades',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const studentId = sanitizeId(req.params.studentId);
    if (!findStudentById(studentId, false)) {
      res.status(404).json({ error: 'Student ID not found.' });
      return;
    }
    const record = addGradeRecord({
      record_id: generateRecordId('GRD'),
      student_id: studentId,
      semester: sanitizeCsvText(req.body?.semester),
      course_code: sanitizeCsvText(req.body?.course_code),
      course_name: sanitizeCsvText(req.body?.course_name),
      credits: sanitizeCsvText(req.body?.credits),
      grade: sanitizeCsvText(req.body?.grade),
      grade_points: sanitizeCsvText(req.body?.grade_points),
      result_status: sanitizeCsvText(req.body?.result_status),
      exam_type: sanitizeCsvText(req.body?.exam_type || 'Regular'),
      is_deleted: 'false',
      updated_at: new Date().toISOString(),
    });
    safeRecordAudit(req, 'ADD_GRADE', 'student', studentId, `Added grade for ${record.course_code}.`);
    res.status(201).json({ record });
  }
);

app.delete(
  '/api/admin/grades/:recordId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const updated = updateGradeRecord(String(req.params.recordId), { is_deleted: 'true' });
    if (!updated) {
      res.status(404).json({ error: 'Grade record not found.' });
      return;
    }
    safeRecordAudit(req, 'REMOVE_GRADE', 'grade', updated.record_id, `Soft-deleted for ${updated.student_id}.`);
    res.json({ ok: true });
  }
);

app.post(
  '/api/admin/students/:studentId/enrollments',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const studentId = sanitizeId(req.params.studentId);
    if (!findStudentById(studentId, false)) {
      res.status(404).json({ error: 'Student ID not found.' });
      return;
    }
    const record = addEnrollmentRecord({
      record_id: generateRecordId('ENR'),
      student_id: studentId,
      semester: sanitizeCsvText(req.body?.semester),
      course_code: sanitizeCsvText(req.body?.course_code),
      course_name: sanitizeCsvText(req.body?.course_name),
      credits: sanitizeCsvText(req.body?.credits),
      course_type: sanitizeCsvText(req.body?.course_type || 'Core'),
      enrollment_status: sanitizeCsvText(req.body?.enrollment_status || 'Registered'),
      academic_year: sanitizeCsvText(req.body?.academic_year),
      is_deleted: 'false',
      updated_at: new Date().toISOString(),
    });
    safeRecordAudit(req, 'ADD_ENROLLMENT', 'student', studentId, `Added enrollment ${record.course_code}.`);
    res.status(201).json({ record });
  }
);

app.delete(
  '/api/admin/enrollments/:recordId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const updated = updateEnrollmentRecord(String(req.params.recordId), { is_deleted: 'true' });
    if (!updated) {
      res.status(404).json({ error: 'Enrollment record not found.' });
      return;
    }
    safeRecordAudit(req, 'REMOVE_ENROLLMENT', 'enrollment', updated.record_id, `Soft-deleted for ${updated.student_id}.`);
    res.json({ ok: true });
  }
);

app.post(
  '/api/admin/students/:studentId/academic-history',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const studentId = sanitizeId(req.params.studentId);
    if (!findStudentById(studentId, false)) {
      res.status(404).json({ error: 'Student ID not found.' });
      return;
    }
    const record = addAcademicHistoryRecord({
      record_id: generateRecordId('HST'),
      student_id: studentId,
      semester: sanitizeCsvText(req.body?.semester),
      academic_year: sanitizeCsvText(req.body?.academic_year),
      credits_registered: sanitizeCsvText(req.body?.credits_registered),
      credits_earned: sanitizeCsvText(req.body?.credits_earned),
      sgpa: sanitizeCsvText(req.body?.sgpa),
      cgpa: sanitizeCsvText(req.body?.cgpa),
      active_backlogs: sanitizeCsvText(req.body?.active_backlogs),
      promotion_status: sanitizeCsvText(req.body?.promotion_status),
      remarks: sanitizeCsvText(req.body?.remarks),
      is_deleted: 'false',
      updated_at: new Date().toISOString(),
    });
    safeRecordAudit(req, 'ADD_ACADEMIC_HISTORY', 'student', studentId, `Added semester ${record.semester} history.`);
    res.status(201).json({ record });
  }
);

app.delete(
  '/api/admin/academic-history/:recordId',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    const updated = updateAcademicHistoryRecord(String(req.params.recordId), { is_deleted: 'true' });
    if (!updated) {
      res.status(404).json({ error: 'Academic history record not found.' });
      return;
    }
    safeRecordAudit(
      req,
      'REMOVE_ACADEMIC_HISTORY',
      'academic_history',
      updated.record_id,
      `Soft-deleted for ${updated.student_id}.`
    );
    res.json({ ok: true });
  }
);

app.get('/api/admin/audit-logs', requireAuth, requireAdminFaculty, (_req, res) => {
  res.json({ logs: listAuditLogs(200) });
});

/* -------------------------------------------------------------------------- */
/* Document Indexing (KLH_Document.pdf)                                        */
/* -------------------------------------------------------------------------- */

app.get('/api/documents/status', requireAuth, (_req, res) => {
  const index = loadDocumentIndex();
  if (!index) {
    res.json({ indexed: false, meta: null });
    return;
  }
  res.json({ indexed: true, meta: index.meta });
});

app.post(
  '/api/admin/documents/upload',
  requireAuth,
  requireAdminFaculty,
  upload.single('file'),
  async (req: AuthedRequest, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select a PDF file (KLH_Document.pdf).' });
        return;
      }
      const index = await indexUploadedPdf(
        req.file.buffer,
        req.file.originalname || 'KLH_Document.pdf',
        req.user!.userId
      );
      safeRecordAudit(
        req,
        'INDEX_DOCUMENT',
        'document',
        index.meta.filename,
        `Indexed ${index.meta.page_count} pages into ${index.meta.chunk_count} chunks.`
      );
      res.status(201).json({ indexed: true, meta: index.meta });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to extract and index PDF.',
      });
    }
  }
);

app.delete(
  '/api/admin/documents',
  requireAuth,
  requireAdminFaculty,
  (req: AuthedRequest, res) => {
    deleteDocumentIndex();
    safeRecordAudit(req, 'REMOVE_DOCUMENT', 'document', 'KLH_Document.pdf', 'Cleared indexed document.');
    res.json({ indexed: false });
  }
);

/* -------------------------------------------------------------------------- */
/* Groq Key Validation & RAG Assistant Routes                                  */
/* -------------------------------------------------------------------------- */

app.post('/api/groq/validate', requireAuth, async (req, res) => {
  const apiKey = String(req.headers['x-groq-api-key'] || req.body?.api_key || '');
  const result = await validateGroqApiKey(apiKey);
  if (!result.valid) {
    res.status(400).json(result);
    return;
  }
  res.json({ valid: true, availableModels: result.availableModels });
});

app.post('/api/rag/ask', requireAuth, async (req: AuthedRequest, res) => {
  const question = String(req.body?.question ?? '').trim();
  if (!question) {
    res.status(400).json({ error: 'Please enter a question about KLH academic rules.' });
    return;
  }
  if (question.length > 1500) {
    res.status(400).json({ error: 'Question must be under 1,500 characters.' });
    return;
  }

  // Never allow students to inspect another student's records through RAG.
  const requestedStudentId =
    req.user!.accountType === 'faculty' && typeof req.body?.student_id === 'string'
      ? req.body.student_id
      : undefined;

  const groqApiKey = String(req.headers['x-groq-api-key'] || '');
  const groqModel = typeof req.body?.model === 'string' ? req.body.model : DEFAULT_GROQ_MODEL;

  try {
    const result = await runRagPipeline({
      question,
      user: req.user!,
      requestedStudentId,
      groqApiKey,
      groqModel,
    });
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Failed to process your question. Please try again.' });
  }
});

/* -------------------------------------------------------------------------- */
/* Public Academic Portal Routes (Regulations Only — ZERO student data)        */
/* -------------------------------------------------------------------------- */

app.get('/api/public/regulations/sections', (_req, res) => {
  const index = loadDocumentIndex();
  if (!index) {
    res.json({ indexed: false, meta: null, sections: [] });
    return;
  }

  const sectionMap = new Map<
    string,
    {
      section_heading: string;
      first_pdf_page: number;
      last_pdf_page: number;
      first_printed_page: number | null;
      last_printed_page: number | null;
      chunk_count: number;
      has_table: boolean;
    }
  >();

  for (const chunk of index.chunks) {
    const existing = sectionMap.get(chunk.section_heading);
    if (!existing) {
      sectionMap.set(chunk.section_heading, {
        section_heading: chunk.section_heading,
        first_pdf_page: chunk.page_number,
        last_pdf_page: chunk.page_number,
        first_printed_page: chunk.printed_page ?? null,
        last_printed_page: chunk.printed_page ?? null,
        chunk_count: 1,
        has_table: chunk.has_table,
      });
    } else {
      existing.first_pdf_page = Math.min(existing.first_pdf_page, chunk.page_number);
      existing.last_pdf_page = Math.max(existing.last_pdf_page, chunk.page_number);
      if (chunk.printed_page != null) {
        existing.first_printed_page =
          existing.first_printed_page == null
            ? chunk.printed_page
            : Math.min(existing.first_printed_page, chunk.printed_page);
        existing.last_printed_page =
          existing.last_printed_page == null
            ? chunk.printed_page
            : Math.max(existing.last_printed_page, chunk.printed_page);
      }
      existing.chunk_count += 1;
      existing.has_table = existing.has_table || chunk.has_table;
    }
  }

  res.json({
    indexed: true,
    meta: {
      ...index.meta,
      public_pdf_url: index.meta.public_pdf_url ?? BUNDLED_KLH_PDF_URL,
    },
    sections: Array.from(sectionMap.values()),
  });
});

app.get('/api/public/regulations/chunks', (req, res) => {
  const index = loadDocumentIndex();
  if (!index) {
    res.json({ indexed: false, chunks: [] });
    return;
  }

  const section = typeof req.query.section === 'string' ? req.query.section.trim() : '';
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const pageParam = typeof req.query.page === 'string' ? Number(req.query.page) : NaN;

  const filtered = index.chunks.filter((chunk) => {
    if (section && chunk.section_heading !== section) return false;
    if (Number.isFinite(pageParam) && pageParam > 0 && chunk.page_number !== pageParam) return false;
    if (query) {
      return (
        chunk.content.toLowerCase().includes(query) ||
        chunk.section_heading.toLowerCase().includes(query)
      );
    }
    return true;
  });

  res.json({
    indexed: true,
    total_matches: filtered.length,
    chunks: filtered.slice(0, 80),
  });
});

app.post('/api/public/groq/validate', (_req, res) => {
  res.status(401).json({ error: 'Please sign in to validate a Groq API key.' });
});

app.post('/api/public/rag/ask', (_req, res) => {
  res.status(401).json({ error: 'Please sign in to use the Academic Rules Assistant.' });
});

// Friendly error handler for multer upload limits and JSON parsing errors.
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: `Upload error: ${err.message}` });
    return;
  }
  res.status(400).json({ error: err.message || 'Bad request.' });
});

/* -------------------------------------------------------------------------- */
/* Vite Dev Middleware / Static Production Assets                              */
/* -------------------------------------------------------------------------- */

async function startServer() {
  // Automatically index the attached KLH_Document.pdf on first boot.
  try {
    const indexed = await ensureBundledDocumentIndexed();
    if (indexed) {
      console.log(
        `Regulations index ready: ${indexed.meta.filename} (${indexed.meta.page_count} pages, ${indexed.meta.chunk_count} chunks)`
      );
    }
  } catch (err) {
    console.warn('Could not auto-index bundled KLH_Document.pdf:', err);
  }

  const isProd = process.env.NODE_ENV === 'production';

  // Hard block direct HTTP access to CSV storage, backend source, and env files
  // BEFORE Vite dev middleware or static handlers can ever touch them.
  app.use((req: Request, res: Response, next: NextFunction) => {
    let decoded = req.path;
    try {
      decoded = decodeURIComponent(req.path);
    } catch {
      res.status(400).json({ error: 'Invalid request path.' });
      return;
    }
    const normalized = path.posix.normalize(decoded).toLowerCase();
    const blockedPrefixes = ['/data', '/server', '/python_backend', '/.env', '/.git'];
    const isBlocked =
      blockedPrefixes.some((p) => normalized === p || normalized.startsWith(`${p}/`)) ||
      normalized.endsWith('.csv') ||
      normalized.endsWith('.env');
    if (isBlocked) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    next();
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KLH Academic Rules Assistant running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});

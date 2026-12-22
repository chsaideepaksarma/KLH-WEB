/**
 * Modular CSV Storage Repository.
 *
 * This module is the ONLY layer that reads or writes CSV files on disk.
 * Keeping CSV logic isolated here makes it straightforward to swap CSV storage
 * for MongoDB or PostgreSQL later without rewriting routes or the academic engine.
 *
 * Files maintained under ./data/:
 *   - students.csv
 *   - faculty.csv
 *   - attendance.csv
 *   - grades.csv
 *   - enrollments.csv
 *   - academic_history.csv
 *   - audit_log.csv
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import type {
  AcademicHistoryRecord,
  AttendanceRecord,
  AuditLogRecord,
  DocumentIndex,
  EnrollmentRecord,
  FacultyRecord,
  GradeRecord,
  PublicFacultyRecord,
  PublicStudentRecord,
  StudentRecord,
} from '../types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const DOCUMENT_INDEX_PATH = path.resolve(DATA_DIR, 'document_index.json');
export const PDF_UPLOAD_PATH = path.resolve(UPLOADS_DIR, 'KLH_Document.pdf');

// Initial hackathon student ID — personal details intentionally left blank.
export const INITIAL_STUDENT_ID = '2710030001';

const TABLE_COLUMNS = {
  students: [
    'student_id',
    'name',
    'email',
    'branch',
    'program',
    'semester',
    'section',
    'academic_year',
    'admission_year',
    'phone',
    'password_hash',
    'is_deleted',
    'data_origin',
    'created_at',
    'updated_at',
  ],
  faculty: [
    'faculty_id',
    'name',
    'email',
    'department',
    'designation',
    'role',
    'password_hash',
    'is_deleted',
    'data_origin',
    'created_at',
    'updated_at',
  ],
  attendance: [
    'record_id',
    'student_id',
    'semester',
    'course_code',
    'course_name',
    'classes_conducted',
    'classes_attended',
    'condonation_status',
    'remarks',
    'is_deleted',
    'data_origin',
    'updated_at',
  ],
  grades: [
    'record_id',
    'student_id',
    'semester',
    'course_code',
    'course_name',
    'credits',
    'grade',
    'grade_points',
    'result_status',
    'exam_type',
    'is_deleted',
    'data_origin',
    'updated_at',
  ],
  enrollments: [
    'record_id',
    'student_id',
    'semester',
    'course_code',
    'course_name',
    'credits',
    'course_type',
    'enrollment_status',
    'academic_year',
    'is_deleted',
    'data_origin',
    'updated_at',
  ],
  academic_history: [
    'record_id',
    'student_id',
    'semester',
    'academic_year',
    'credits_registered',
    'credits_earned',
    'sgpa',
    'cgpa',
    'active_backlogs',
    'promotion_status',
    'remarks',
    'is_deleted',
    'data_origin',
    'updated_at',
  ],
  audit_log: [
    'log_id',
    'timestamp',
    'actor_id',
    'actor_type',
    'actor_role',
    'action',
    'target_type',
    'target_id',
    'details',
  ],
} as const;

type TableName = keyof typeof TABLE_COLUMNS;

/**
 * Resolves a table file path safely inside DATA_DIR (blocks path traversal).
 */
function resolveTablePath(table: TableName): string {
  const filePath = path.resolve(DATA_DIR, `${table}.csv`);
  if (!filePath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return filePath;
}

/**
 * Writes rows atomically using a temporary file and rename to avoid corruption.
 */
function writeTable<T extends object>(table: TableName, rows: T[]): void {
  const filePath = resolveTablePath(table);
  const columns = [...TABLE_COLUMNS[table]];
  const csvOutput = stringify(rows, { header: true, columns });
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, csvOutput, 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * Reads all rows from a CSV table as plain string objects.
 */
function readTable<T extends object>(table: TableName): T[] {
  const filePath = resolveTablePath(table);
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const content = fs.readFileSync(filePath, 'utf8');
  if (!content.trim()) {
    return [];
  }
  return parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: false,
    relax_quotes: true,
  }) as T[];
}

/**
 * Strips password_hash before returning a student object outside the auth layer.
 */
export function toPublicStudent(row: StudentRecord): PublicStudentRecord {
  const { password_hash, ...rest } = row;
  return {
    ...rest,
    has_password: Boolean(password_hash && password_hash.trim().length > 0),
  };
}

/**
 * Strips password_hash before returning a faculty object outside the auth layer.
 */
export function toPublicFaculty(row: FacultyRecord): PublicFacultyRecord {
  const { password_hash, ...rest } = row;
  return {
    ...rest,
    has_password: Boolean(password_hash && password_hash.trim().length > 0),
  };
}

/**
 * Ensures ./data/, ./data/uploads/, and all required CSV files exist.
 * Seeds exactly ONE initial student row (2710030001) with all personal
 * fields left intentionally blank.
 */
export function initializeStorage(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const tables = Object.keys(TABLE_COLUMNS) as TableName[];
  for (const table of tables) {
    const filePath = resolveTablePath(table);
    if (!fs.existsSync(filePath)) {
      if (table === 'students') {
        const now = new Date().toISOString();
        const initialStudent: StudentRecord = {
          student_id: INITIAL_STUDENT_ID,
          name: '',
          email: '',
          branch: '',
          program: '',
          semester: '',
          section: '',
          academic_year: '',
          admission_year: '',
          phone: '',
          password_hash: '',
          is_deleted: 'false',
          created_at: now,
          updated_at: now,
        };
        writeTable('students', [initialStudent]);
      } else {
        writeTable(table, []);
      }
    }
  }
}

export function generateRecordId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/* -------------------------------------------------------------------------- */
/* Students                                                                    */
/* -------------------------------------------------------------------------- */

export function listStudents(includeDeleted = false): StudentRecord[] {
  const rows = readTable<StudentRecord>('students');
  return includeDeleted ? rows : rows.filter((r) => r.is_deleted !== 'true');
}

export function findStudentById(studentId: string, includeDeleted = false): StudentRecord | null {
  const target = studentId.trim();
  const rows = readTable<StudentRecord>('students');
  const match = rows.find((r) => r.student_id === target);
  if (!match) return null;
  if (!includeDeleted && match.is_deleted === 'true') return null;
  return match;
}

export function createStudent(student: StudentRecord): StudentRecord {
  const rows = readTable<StudentRecord>('students');
  if (rows.some((r) => r.student_id === student.student_id)) {
    throw new Error(`Student ID ${student.student_id} already exists.`);
  }
  rows.push(student);
  writeTable('students', rows);
  return student;
}

export function updateStudent(studentId: string, updates: Partial<StudentRecord>): StudentRecord | null {
  const rows = readTable<StudentRecord>('students');
  const index = rows.findIndex((r) => r.student_id === studentId);
  if (index === -1) return null;
  rows[index] = {
    ...rows[index],
    ...updates,
    student_id: rows[index].student_id, // primary key is immutable
    updated_at: new Date().toISOString(),
  };
  writeTable('students', rows);
  return rows[index];
}

export function setStudentDeleted(studentId: string, deleted: boolean): StudentRecord | null {
  return updateStudent(studentId, { is_deleted: deleted ? 'true' : 'false' });
}

/* -------------------------------------------------------------------------- */
/* Faculty                                                                     */
/* -------------------------------------------------------------------------- */

export function listFaculty(includeDeleted = false): FacultyRecord[] {
  const rows = readTable<FacultyRecord>('faculty');
  return includeDeleted ? rows : rows.filter((r) => r.is_deleted !== 'true');
}

export function findFacultyById(facultyId: string, includeDeleted = false): FacultyRecord | null {
  const target = facultyId.trim();
  const rows = readTable<FacultyRecord>('faculty');
  const match = rows.find((r) => r.faculty_id === target);
  if (!match) return null;
  if (!includeDeleted && match.is_deleted === 'true') return null;
  return match;
}

export function createFaculty(faculty: FacultyRecord): FacultyRecord {
  const rows = readTable<FacultyRecord>('faculty');
  if (rows.some((r) => r.faculty_id === faculty.faculty_id)) {
    throw new Error(`Faculty ID ${faculty.faculty_id} already exists.`);
  }
  rows.push(faculty);
  writeTable('faculty', rows);
  return faculty;
}

export function updateFaculty(facultyId: string, updates: Partial<FacultyRecord>): FacultyRecord | null {
  const rows = readTable<FacultyRecord>('faculty');
  const index = rows.findIndex((r) => r.faculty_id === facultyId);
  if (index === -1) return null;
  rows[index] = {
    ...rows[index],
    ...updates,
    faculty_id: rows[index].faculty_id,
    updated_at: new Date().toISOString(),
  };
  writeTable('faculty', rows);
  return rows[index];
}

export function setFacultyDeleted(facultyId: string, deleted: boolean): FacultyRecord | null {
  return updateFaculty(facultyId, { is_deleted: deleted ? 'true' : 'false' });
}

/* -------------------------------------------------------------------------- */
/* Student Academic Record Tables                                              */
/* -------------------------------------------------------------------------- */

export function listAttendanceByStudent(studentId: string, includeDeleted = false): AttendanceRecord[] {
  return readTable<AttendanceRecord>('attendance').filter(
    (r) => r.student_id === studentId && (includeDeleted || r.is_deleted !== 'true')
  );
}

export function addAttendanceRecord(record: AttendanceRecord): AttendanceRecord {
  const rows = readTable<AttendanceRecord>('attendance');
  rows.push(record);
  writeTable('attendance', rows);
  return record;
}

export function updateAttendanceRecord(recordId: string, updates: Partial<AttendanceRecord>): AttendanceRecord | null {
  const rows = readTable<AttendanceRecord>('attendance');
  const idx = rows.findIndex((r) => r.record_id === recordId);
  if (idx === -1) return null;
  rows[idx] = { ...rows[idx], ...updates, record_id: rows[idx].record_id, updated_at: new Date().toISOString() };
  writeTable('attendance', rows);
  return rows[idx];
}

export function listGradesByStudent(studentId: string, includeDeleted = false): GradeRecord[] {
  return readTable<GradeRecord>('grades').filter(
    (r) => r.student_id === studentId && (includeDeleted || r.is_deleted !== 'true')
  );
}

export function addGradeRecord(record: GradeRecord): GradeRecord {
  const rows = readTable<GradeRecord>('grades');
  rows.push(record);
  writeTable('grades', rows);
  return record;
}

export function updateGradeRecord(recordId: string, updates: Partial<GradeRecord>): GradeRecord | null {
  const rows = readTable<GradeRecord>('grades');
  const idx = rows.findIndex((r) => r.record_id === recordId);
  if (idx === -1) return null;
  rows[idx] = { ...rows[idx], ...updates, record_id: rows[idx].record_id, updated_at: new Date().toISOString() };
  writeTable('grades', rows);
  return rows[idx];
}

export function listEnrollmentsByStudent(studentId: string, includeDeleted = false): EnrollmentRecord[] {
  return readTable<EnrollmentRecord>('enrollments').filter(
    (r) => r.student_id === studentId && (includeDeleted || r.is_deleted !== 'true')
  );
}

export function addEnrollmentRecord(record: EnrollmentRecord): EnrollmentRecord {
  const rows = readTable<EnrollmentRecord>('enrollments');
  rows.push(record);
  writeTable('enrollments', rows);
  return record;
}

export function updateEnrollmentRecord(recordId: string, updates: Partial<EnrollmentRecord>): EnrollmentRecord | null {
  const rows = readTable<EnrollmentRecord>('enrollments');
  const idx = rows.findIndex((r) => r.record_id === recordId);
  if (idx === -1) return null;
  rows[idx] = { ...rows[idx], ...updates, record_id: rows[idx].record_id, updated_at: new Date().toISOString() };
  writeTable('enrollments', rows);
  return rows[idx];
}

export function listAcademicHistoryByStudent(studentId: string, includeDeleted = false): AcademicHistoryRecord[] {
  return readTable<AcademicHistoryRecord>('academic_history').filter(
    (r) => r.student_id === studentId && (includeDeleted || r.is_deleted !== 'true')
  );
}

export function addAcademicHistoryRecord(record: AcademicHistoryRecord): AcademicHistoryRecord {
  const rows = readTable<AcademicHistoryRecord>('academic_history');
  rows.push(record);
  writeTable('academic_history', rows);
  return record;
}

export function updateAcademicHistoryRecord(
  recordId: string,
  updates: Partial<AcademicHistoryRecord>
): AcademicHistoryRecord | null {
  const rows = readTable<AcademicHistoryRecord>('academic_history');
  const idx = rows.findIndex((r) => r.record_id === recordId);
  if (idx === -1) return null;
  rows[idx] = { ...rows[idx], ...updates, record_id: rows[idx].record_id, updated_at: new Date().toISOString() };
  writeTable('academic_history', rows);
  return rows[idx];
}

/* -------------------------------------------------------------------------- */
/* Audit Log                                                                   */
/* -------------------------------------------------------------------------- */

export function appendAuditLog(entry: Omit<AuditLogRecord, 'log_id' | 'timestamp'>): AuditLogRecord {
  const rows = readTable<AuditLogRecord>('audit_log');
  const fullEntry: AuditLogRecord = {
    log_id: generateRecordId('AUD'),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  rows.push(fullEntry);
  writeTable('audit_log', rows);
  return fullEntry;
}

export function listAuditLogs(limit = 150): AuditLogRecord[] {
  const rows = readTable<AuditLogRecord>('audit_log');
  return rows.slice(-limit).reverse();
}

/* -------------------------------------------------------------------------- */
/* Document Index Storage                                                      */
/* -------------------------------------------------------------------------- */

export function saveDocumentIndex(index: DocumentIndex): void {
  const tempPath = `${DOCUMENT_INDEX_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(index, null, 2), 'utf8');
  fs.renameSync(tempPath, DOCUMENT_INDEX_PATH);
}

export function loadDocumentIndex(): DocumentIndex | null {
  if (!fs.existsSync(DOCUMENT_INDEX_PATH)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(DOCUMENT_INDEX_PATH, 'utf8');
    return JSON.parse(raw) as DocumentIndex;
  } catch {
    return null;
  }
}

export function deleteDocumentIndex(): void {
  if (fs.existsSync(DOCUMENT_INDEX_PATH)) {
    fs.unlinkSync(DOCUMENT_INDEX_PATH);
  }
  if (fs.existsSync(PDF_UPLOAD_PATH)) {
    fs.unlinkSync(PDF_UPLOAD_PATH);
  }
}

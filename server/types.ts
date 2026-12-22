/**
 * Shared TypeScript types for the KLH Academic Rules Assistant backend.
 * Keeping all record shapes in one file makes the CSV schema and API
 * contracts easy for B.Tech students to read and maintain.
 */

export type AccountType = 'student' | 'faculty';
export type FacultyRole = 'admin' | 'non_admin';

export interface StudentRecord {
  student_id: string;
  name: string;
  email: string;
  branch: string;
  program: string;
  semester: string;
  section: string;
  academic_year: string;
  admission_year: string;
  phone: string;
  password_hash: string;
  is_deleted: string; // 'true' | 'false' for soft deletion
  data_origin?: string; // 'synthetic_demo' | 'official' | ''
  created_at: string;
  updated_at: string;
}

export type PublicStudentRecord = Omit<StudentRecord, 'password_hash'> & {
  has_password: boolean;
};

export interface FacultyRecord {
  faculty_id: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  role: FacultyRole;
  password_hash: string;
  is_deleted: string; // 'true' | 'false' for soft deletion
  data_origin?: string; // 'synthetic_demo' | 'official' | ''
  created_at: string;
  updated_at: string;
}

export type PublicFacultyRecord = Omit<FacultyRecord, 'password_hash'> & {
  has_password: boolean;
};

export interface AttendanceRecord {
  record_id: string;
  student_id: string;
  semester: string;
  course_code: string;
  course_name: string;
  classes_conducted: string;
  classes_attended: string;
  condonation_status: string;
  remarks: string;
  is_deleted: string;
  data_origin?: string;
  updated_at: string;
}

export interface GradeRecord {
  record_id: string;
  student_id: string;
  semester: string;
  course_code: string;
  course_name: string;
  credits: string;
  grade: string;
  grade_points: string;
  result_status: string;
  exam_type: string;
  is_deleted: string;
  data_origin?: string;
  updated_at: string;
}

export interface EnrollmentRecord {
  record_id: string;
  student_id: string;
  semester: string;
  course_code: string;
  course_name: string;
  credits: string;
  course_type: string;
  enrollment_status: string;
  academic_year: string;
  is_deleted: string;
  data_origin?: string;
  updated_at: string;
}

export interface AcademicHistoryRecord {
  record_id: string;
  student_id: string;
  semester: string;
  academic_year: string;
  credits_registered: string;
  credits_earned: string;
  sgpa: string;
  cgpa: string;
  active_backlogs: string;
  promotion_status: string;
  remarks: string;
  is_deleted: string;
  data_origin?: string;
  updated_at: string;
}

export interface AuditLogRecord {
  log_id: string;
  timestamp: string;
  actor_id: string;
  actor_type: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
}

export interface AuthenticatedUser {
  userId: string;
  accountType: AccountType;
  facultyRole?: FacultyRole;
  name: string;
}

export interface DocumentChunk {
  chunk_id: string;
  page_number: number; // 1-based PDF page number
  printed_page?: number | null; // Printed header page number inside the PDF (e.g., 2–29)
  section_heading: string;
  content: string;
  has_table: boolean;
}

export interface DocumentIndexMeta {
  filename: string;
  public_pdf_url?: string | null;
  uploaded_at: string;
  uploaded_by: string;
  page_count: number;
  chunk_count: number;
  table_chunk_count: number;
}

export interface DocumentIndex {
  meta: DocumentIndexMeta;
  chunks: DocumentChunk[];
}

export interface RetrievedChunk extends DocumentChunk {
  bm25_score: number;
  vector_score: number;
  combined_score: number;
  matched_terms: string[];
}

export type AcademicModuleName =
  | 'attendance'
  | 'grading'
  | 'examination'
  | 'registration'
  | 'honours_minor'
  | 'malpractice'
  | 'branch_change'
  | 'general';

export interface CalculationResult {
  module: AcademicModuleName;
  status: 'calculated' | 'insufficient_evidence' | 'missing_record' | 'not_applicable';
  summary: string;
  deterministic_values: Record<string, string | number | boolean | null>;
  thresholds_used: Array<{
    name: string;
    value: string;
    source_page: number;
    source_section: string;
    evidence_excerpt: string;
  }>;
  missing_items: string[];
}

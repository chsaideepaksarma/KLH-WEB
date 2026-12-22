export type AccountType = 'student' | 'faculty';
export type FacultyRole = 'admin' | 'non_admin';

export interface AuthUser {
  userId: string;
  accountType: AccountType;
  facultyRole?: FacultyRole;
  name: string;
}

export interface DocumentMeta {
  filename: string;
  public_pdf_url?: string | null;
  uploaded_at: string;
  uploaded_by: string;
  page_count: number;
  chunk_count: number;
  table_chunk_count: number;
}

export interface RegulationSection {
  section_heading: string;
  first_pdf_page: number;
  last_pdf_page: number;
  first_printed_page: number | null;
  last_printed_page: number | null;
  chunk_count: number;
  has_table: boolean;
}

export interface RegulationChunk {
  chunk_id: string;
  page_number: number;
  printed_page?: number | null;
  section_heading: string;
  content: string;
  has_table: boolean;
}

export interface AuthStatus {
  needsSetup: boolean;
  envAdminConfigured: boolean;
  initialStudentId: string;
  initialStudentHasPassword: boolean;
  document: DocumentMeta | null;
  allowedGroqModels: string[];
  defaultGroqModel: string;
}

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
  is_deleted: string;
  data_origin?: string;
  created_at: string;
  updated_at: string;
  has_password: boolean;
}

export interface FacultyRecord {
  faculty_id: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  role: FacultyRole;
  is_deleted: string;
  data_origin?: string;
  created_at: string;
  updated_at: string;
  has_password: boolean;
}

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
  percentage?: number | null;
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
  data_origin?: string;
  updated_at: string;
}

export interface StudentBundle {
  student: StudentRecord;
  attendance: AttendanceRecord[];
  grades: GradeRecord[];
  enrollments: EnrollmentRecord[];
  academic_history: AcademicHistoryRecord[];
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

export interface RagCitation {
  chunk_id: string;
  page_number: number;
  printed_page: number | null;
  section_heading: string;
  has_table: boolean;
  score: number;
  excerpt: string;
}

export interface RagQueryResult {
  question: string;
  intent: {
    module: string;
    needs_student_data: boolean;
    requested_data_types: string[];
  };
  document_indexed: boolean;
  document_filename: string | null;
  public_pdf_url: string | null;
  target_student_id: string | null;
  student_records_consulted: Record<string, unknown>;
  calculation: {
    module: string;
    status: string;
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
  };
  citations: RagCitation[];
  llm_used: boolean;
  llm_model: string | null;
  llm_error: string | null;
  answer: string;
}

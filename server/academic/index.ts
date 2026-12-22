/**
 * Academic Engine Dispatcher.
 *
 * Classifies a student's question into one of the seven deterministic modules,
 * determines whether personal student records are needed, and executes the
 * matching module using only real CSV data and retrieved PDF evidence.
 */

import type {
  AcademicHistoryRecord,
  AcademicModuleName,
  AttendanceRecord,
  CalculationResult,
  EnrollmentRecord,
  GradeRecord,
  RetrievedChunk,
  StudentRecord,
} from '../types.ts';
import { evaluateAttendance } from './attendance.ts';
import { evaluateBranchChange } from './branchChange.ts';
import { evaluateExaminationRules } from './examination.ts';
import { evaluateGrading } from './grading.ts';
import { evaluateHonoursMinor } from './honoursMinor.ts';
import { evaluateMalpractice } from './malpractice.ts';
import { evaluateRegistration } from './registration.ts';

export type QueryStyle = 'factual' | 'eligibility' | 'calculation' | 'multi_part';

export interface QuestionIntent {
  module: AcademicModuleName;
  needsStudentData: boolean;
  requestedDataTypes: Array<'profile' | 'attendance' | 'grades' | 'enrollments' | 'academic_history'>;
  queryStyle: QueryStyle;
}

/**
 * Distinguishes general university policy questions from questions that
 * genuinely require a student's personal academic records.
 */
function detectPersonalRecordNeed(q: string): boolean {
  // Explicit general-policy phrasings should NOT pull personal records.
  const isGeneralPolicy =
    /\b(what is the (minimum|maximum|rule|policy|penalty|penalties|condition|conditions|difference|split|requirement|requirements)|under absolute grading|when can relative grading|in the college of engineering|who is eligible|what are the (conditions|penalties|rules|requirements)|what happens if a student|how are marks split)\b/i.test(
      q
    ) && !/\b(my|mine|am i|do i|have i|for me|my status)\b/i.test(q);

  if (isGeneralPolicy) {
    return false;
  }

  return /\b(my|mine|am i|do i|have i|will i|for me|my status|eligible to|can i (write|appear|change|register|take|apply|get|qualify|reappear|drop|add)|should i|what must i do)\b/i.test(
    q
  );
}

/**
 * Detects whether a question asks about multiple regulations/conditions.
 */
function detectQueryStyle(q: string, module: AcademicModuleName): QueryStyle {
  if (
    /\band\b.*\b(how|what|when|will|from which|what must)\b/i.test(q) ||
    /\bdifference between\b/i.test(q) ||
    (q.match(/\?/g) || []).length > 1
  ) {
    return 'multi_part';
  }
  if (/\b(am i|eligible|eligibility|qualify|can i|allowed to|permitted to)\b/i.test(q)) {
    return 'eligibility';
  }
  if (
    /\b(\d{1,3}\s*%|calculate|compute|how many credits|what letter grade|grade point|cgpa|sgpa|weighted)\b/i.test(
      q
    ) ||
    module === 'grading'
  ) {
    return 'calculation';
  }
  return 'factual';
}

/**
 * Transparent keyword-based intent classifier that separates general policy
 * queries from personal record lookups and chooses the right academic module.
 */
export function classifyQuestion(question: string): QuestionIntent {
  const q = question.toLowerCase();
  const needsPersonal = detectPersonalRecordNeed(q);

  // If a student states a hypothetical number (e.g., "I have 78% attendance"),
  // we still allow checking their stored record only if they didn't ask a pure
  // hypothetical rule question — except we always flag needsPersonal accurately.
  if (/(malpractice|unfair means|cheat|impersonat|copied|debarred|penalty|punishment|plagiarism)/.test(q)) {
    return {
      module: 'malpractice',
      needsStudentData: false,
      requestedDataTypes: [],
      queryStyle: detectQueryStyle(q, 'malpractice'),
    };
  }
  if (/(branch change|change of branch|change my branch|sliding|transfer branch)/.test(q)) {
    const wantsPersonal = needsPersonal || /\bchange my branch\b/.test(q);
    return {
      module: 'branch_change',
      needsStudentData: wantsPersonal,
      requestedDataTypes: wantsPersonal ? ['profile', 'academic_history'] : [],
      queryStyle: detectQueryStyle(q, 'branch_change'),
    };
  }
  if (/(honours|honors|minor|double major|specialization)/.test(q)) {
    return {
      module: 'honours_minor',
      needsStudentData: needsPersonal,
      requestedDataTypes: needsPersonal ? ['profile', 'academic_history', 'enrollments'] : [],
      queryStyle: detectQueryStyle(q, 'honours_minor'),
    };
  }
  if (/(attendance|condonation|detained|classes missed|absent|75%|85%|65%)/.test(q)) {
    return {
      module: 'attendance',
      needsStudentData: needsPersonal,
      requestedDataTypes: needsPersonal ? ['attendance'] : [],
      queryStyle: detectQueryStyle(q, 'attendance'),
    };
  }
  if (/(grade|cgpa|sgpa|gpa|grade point|letter grade|distinction|first class|relative grading|absolute grading)/.test(q)) {
    return {
      module: 'grading',
      needsStudentData: needsPersonal,
      requestedDataTypes: needsPersonal ? ['grades', 'academic_history'] : [],
      queryStyle: detectQueryStyle(q, 'grading'),
    };
  }
  if (/(register|registration|credit limit|max credit|min credit|overload|underload|decelerat|accelerat|drop course|add course|enroll|summer term)/.test(q)) {
    return {
      module: 'registration',
      needsStudentData: needsPersonal,
      requestedDataTypes: needsPersonal ? ['enrollments', 'academic_history'] : [],
      queryStyle: detectQueryStyle(q, 'registration'),
    };
  }
  if (/(exam|examination|supplementary|revaluation|betterment|end sem|semester-end|semester-in|internal|external|backlog|arrear|pass mark|remedial|make-up)/.test(q)) {
    const reqTypes: QuestionIntent['requestedDataTypes'] = needsPersonal
      ? /\b(attendance|medical|condonation|eligib|write the|appear for|sit for|examination)\b/.test(q)
        ? ['attendance', 'grades', 'academic_history']
        : ['grades', 'academic_history']
      : [];
    return {
      module: 'examination',
      needsStudentData: needsPersonal,
      requestedDataTypes: reqTypes,
      queryStyle: detectQueryStyle(q, 'examination'),
    };
  }

  const asksHistoryGap = /\b(academic history|history|incomplete|missing|gap|semester)\b/.test(q);
  return {
    module: 'general',
    needsStudentData: needsPersonal,
    requestedDataTypes: needsPersonal
      ? asksHistoryGap
        ? ['profile', 'grades', 'enrollments', 'academic_history']
        : ['profile', 'academic_history']
      : [],
    queryStyle: detectQueryStyle(q, 'general'),
  };
}

export interface StudentContextBundle {
  profile: StudentRecord | null;
  attendance: AttendanceRecord[];
  grades: GradeRecord[];
  enrollments: EnrollmentRecord[];
  academicHistory: AcademicHistoryRecord[];
}

export function runAcademicEngine(
  intent: QuestionIntent,
  studentContext: StudentContextBundle,
  evidenceChunks: RetrievedChunk[]
): CalculationResult {
  switch (intent.module) {
    case 'attendance':
      return evaluateAttendance(studentContext.attendance, evidenceChunks);
    case 'grading':
      return evaluateGrading(studentContext.grades, evidenceChunks);
    case 'examination':
      return evaluateExaminationRules(studentContext.grades, studentContext.academicHistory, evidenceChunks);
    case 'registration':
      return evaluateRegistration(studentContext.enrollments, evidenceChunks);
    case 'honours_minor':
      return evaluateHonoursMinor(studentContext.academicHistory, evidenceChunks);
    case 'malpractice':
      return evaluateMalpractice(evidenceChunks);
    case 'branch_change':
      return evaluateBranchChange(studentContext.profile, studentContext.academicHistory, evidenceChunks);
    default:
      return {
        module: 'general',
        status: evidenceChunks.length > 0 ? 'not_applicable' : 'insufficient_evidence',
        summary:
          evidenceChunks.length > 0
            ? 'No specialized numeric calculator was required; answering directly from retrieved document excerpts.'
            : 'KLH_Document.pdf has not been uploaded or no relevant excerpts matched your question.',
        deterministic_values: {},
        thresholds_used: [],
        missing_items: evidenceChunks.length > 0 ? [] : ['Relevant regulation evidence from KLH_Document.pdf'],
      };
  }
}

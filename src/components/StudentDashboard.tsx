import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  CalendarCheck,
  GraduationCap,
  History,
  LayoutDashboard,
  MessageSquareText,
  User,
} from 'lucide-react';
import { ApiError, apiRequest } from '../api.ts';
import type { AuthStatus, AuthUser, StudentBundle } from '../types.ts';
import { AcademicAssistantPanel } from './AcademicAssistantPanel.tsx';
import { AppShell, type ShellNavItem } from './AppShell.tsx';
import { StudentRecordTabs, type StudentTabKey } from './StudentRecordTabs.tsx';

type ActiveSection = 'dashboard' | StudentTabKey | 'assistant';

interface StudentDashboardProps {
  token: string;
  user: AuthUser;
  authStatus: AuthStatus;
  groqApiKey: string;
  onChangeGroqApiKey: (key: string) => void;
  onLogout: () => void;
  onOpenPortal: () => void;
  onOpenPdfPage: (pdfPage: number) => void;
}

const NAV_ITEMS: ShellNavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'students', label: 'Students', icon: User },
  { key: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { key: 'grades', label: 'Grades', icon: Award },
  { key: 'enrollments', label: 'Enrollments', icon: GraduationCap },
  { key: 'academic_history', label: 'Academic History', icon: History },
  { key: 'assistant', label: 'AI Academic Assistant', icon: MessageSquareText },
];

export function StudentDashboard({
  token,
  user,
  authStatus,
  groqApiKey,
  onChangeGroqApiKey,
  onLogout,
  onOpenPortal,
  onOpenPdfPage,
}: StudentDashboardProps) {
  const [activeTab, setActiveTab] = useState<ActiveSection>('dashboard');
  const [bundle, setBundle] = useState<StudentBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiRequest<StudentBundle>('/api/student/me/overview', { token });
        if (active) setBundle(data);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Unable to load your student records.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [token]);

  const studentName = bundle?.student.name?.trim()
    ? bundle.student.name
    : `Student ${user.userId}`;

  // Honest real-data calculations (never fabricate numbers when records are missing)
  const attendanceConducted =
    bundle?.attendance.reduce((s, r) => s + (Number(r.classes_conducted) || 0), 0) ?? 0;
  const attendanceAttended =
    bundle?.attendance.reduce((s, r) => s + (Number(r.classes_attended) || 0), 0) ?? 0;
  const overallAttendancePct =
    attendanceConducted > 0
      ? `${((attendanceAttended / attendanceConducted) * 100).toFixed(2)}%`
      : null;

  const activeCredits =
    bundle?.enrollments
      .filter((r) => !/dropped|withdrawn/i.test(r.enrollment_status || ''))
      .reduce((s, r) => s + (Number(r.credits) || 0), 0) ?? 0;

  const latestHistory =
    bundle && bundle.academic_history.length > 0
      ? bundle.academic_history[bundle.academic_history.length - 1]
      : null;

  const pageMeta: Record<ActiveSection, { title: string; description: string }> = {
    dashboard: {
      title: 'Student Overview',
      description: `Academic summary and quick access for Student ID ${user.userId}.`,
    },
    students: {
      title: 'Students',
      description: 'Your personal and programme details as stored by the university.',
    },
    attendance: {
      title: 'Attendance',
      description: 'Course-wise classes conducted, attended, and computed percentages.',
    },
    grades: {
      title: 'Grades',
      description: 'Course-wise letter grades, credits, grade points, and examination outcomes.',
    },
    enrollments: {
      title: 'Enrollments',
      description: 'Current and historical course registrations and credit load.',
    },
    academic_history: {
      title: 'Academic History',
      description: 'Semester-wise progression, credits earned, SGPA, CGPA, and backlog records.',
    },
    assistant: {
      title: 'AI Academic Assistant',
      description: 'Ask questions grounded strictly in KLH_Document.pdf and your own records.',
    },
  };

  return (
    <AppShell
      portalLabel="Student Portal"
      userName={studentName}
      userId={user.userId}
      roleLabel="Student"
      navItems={NAV_ITEMS}
      activeKey={activeTab}
      onSelectKey={(k) => setActiveTab(k as ActiveSection)}
      onOpenPortal={onOpenPortal}
      onOpenProfile={() => setActiveTab('students')}
      onLogout={onLogout}
      pageTitle={pageMeta[activeTab].title}
      pageDescription={pageMeta[activeTab].description}
    >
      {activeTab === 'assistant' ? (
        <AcademicAssistantPanel
          token={token}
          accountType="student"
          documentMeta={authStatus.document}
          groqApiKey={groqApiKey}
          onChangeGroqApiKey={onChangeGroqApiKey}
          allowedModels={authStatus.allowedGroqModels}
          defaultModel={authStatus.defaultGroqModel}
          onOpenPdfPage={onOpenPdfPage}
        />
      ) : loading ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3 animate-pulse">
          <div className="h-4 bg-slate-200 rounded w-1/3" />
          <div className="h-4 bg-slate-100 rounded w-2/3" />
          <div className="h-4 bg-slate-100 rounded w-1/2" />
        </div>
      ) : error ? (
        <div
          role="alert"
          className="border border-red-200 bg-red-50 text-red-800 text-sm rounded-lg px-4 py-3"
        >
          {error}
        </div>
      ) : bundle && activeTab === 'dashboard' ? (
        <div className="space-y-6">
          {/* Student identity banner */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#9B1C2E]">Academic Record Summary</p>
              <h2 className="mt-1 text-xl font-semibold text-slate-900">{studentName}</h2>
              <p className="mt-1 text-xs text-slate-500">
                <span className="font-mono tabular-nums">{bundle.student.student_id}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{bundle.student.program || 'Programme not yet recorded'}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{bundle.student.branch || 'Branch not yet recorded'}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>
                  {bundle.student.semester
                    ? `Semester ${bundle.student.semester}`
                    : 'Semester not yet recorded'}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('assistant')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Ask Rules Assistant
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Honest KPI strip — zero fabricated numbers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className="bg-white border border-slate-200 hover:border-[#9B1C2E]/40 rounded-lg p-5 text-left transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Overall Attendance</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {overallAttendancePct ?? 'No data'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {bundle.attendance.length > 0
                  ? `${attendanceAttended}/${attendanceConducted} classes recorded`
                  : 'No attendance records available'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('grades')}
              className="bg-white border border-slate-200 hover:border-[#9B1C2E]/40 rounded-lg p-5 text-left transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Recorded Grades</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {bundle.grades.length > 0 ? bundle.grades.length : 'No data'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {bundle.grades.length > 0
                  ? 'Course result rows published'
                  : 'No grade records available'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('enrollments')}
              className="bg-white border border-slate-200 hover:border-[#9B1C2E]/40 rounded-lg p-5 text-left transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Registered Credits</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {bundle.enrollments.length > 0 ? activeCredits : 'No data'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {bundle.enrollments.length > 0
                  ? `${bundle.enrollments.length} enrollment row(s)`
                  : 'No enrollments recorded'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('academic_history')}
              className="bg-white border border-slate-200 hover:border-[#9B1C2E]/40 rounded-lg p-5 text-left transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Latest CGPA</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {latestHistory?.cgpa ? latestHistory.cgpa : 'No data'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {latestHistory
                  ? `Semester ${latestHistory.semester} · Backlogs: ${latestHistory.active_backlogs || '—'}`
                  : 'No academic history available'}
              </p>
            </button>
          </div>

          {/* Quick links & Regulations authority */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
              <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                Quick Navigation
              </h3>
              <div className="mt-3 divide-y divide-slate-100">
                {[
                  { key: 'students', label: 'View Student Profile', note: 'Personal & academic details' },
                  { key: 'attendance', label: 'Inspect Course Attendance', note: 'Classes conducted & attended' },
                  { key: 'grades', label: 'Check Grades & Results', note: 'Credits, grades & grade points' },
                  { key: 'enrollments', label: 'Review Course Enrollments', note: 'Current & historical registrations' },
                  { key: 'academic_history', label: 'Academic Progression History', note: 'Semester SGPA & CGPA' },
                ].map((link) => (
                  <button
                    key={link.key}
                    type="button"
                    onClick={() => setActiveTab(link.key as ActiveSection)}
                    className="w-full py-3 flex items-center justify-between gap-4 text-left hover:text-[#9B1C2E] transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{link.label}</p>
                      <p className="text-xs text-slate-500">{link.note}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                  Regulations Authority
                </h3>
                <p className="mt-3 text-sm font-medium text-slate-900">
                  {authStatus.document?.filename || 'KLH_Document.pdf'}
                </p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {authStatus.document
                    ? `${authStatus.document.page_count} PDF pages indexed into ${authStatus.document.chunk_count} searchable chunks. All rule checks cite exact section headings and page numbers.`
                    : 'Waiting for Admin Faculty to upload and index KLH_Document.pdf.'}
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onOpenPdfPage(1)}
                  className="text-xs font-medium text-[#9B1C2E] hover:underline"
                >
                  Open PDF Handbook
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('assistant')}
                  className="text-xs font-medium text-slate-700 hover:underline"
                >
                  Ask a question
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : bundle ? (
        <StudentRecordTabs activeTab={activeTab as StudentTabKey} bundle={bundle} />
      ) : null}
    </AppShell>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  FileUp,
  LayoutDashboard,
  MessageSquareText,
  Search,
  User,
  UserPlus,
} from 'lucide-react';
import { ApiError, apiRequest } from '../api.ts';
import type {
  AuditLogRecord,
  AuthStatus,
  AuthUser,
  DocumentMeta,
  FacultyRecord,
} from '../types.ts';
import { AcademicAssistantPanel } from './AcademicAssistantPanel.tsx';
import { AdminDocumentPanel } from './AdminDocumentPanel.tsx';
import { AdminManageUsersPanel } from './AdminManageUsersPanel.tsx';
import { AppShell, type ShellNavItem } from './AppShell.tsx';
import { FacultyStudentRecordsPanel } from './FacultyStudentRecordsPanel.tsx';

type FacultyTab =
  | 'dashboard'
  | 'profile'
  | 'manage'
  | 'records'
  | 'documents'
  | 'audit'
  | 'assistant';

interface FacultySummary {
  role: string;
  active_student_count: number;
  students_with_profiles: number;
  students_with_attendance: number;
  students_with_grades: number;
  students_with_enrollments: number;
  document: DocumentMeta | null;
  active_faculty_count: number | null;
  recent_audit_logs: AuditLogRecord[];
}

interface FacultyDashboardProps {
  token: string;
  user: AuthUser;
  authStatus: AuthStatus;
  groqApiKey: string;
  onChangeGroqApiKey: (key: string) => void;
  onRefreshStatus: () => Promise<void>;
  onLogout: () => void;
  onOpenPortal: () => void;
  onOpenPdfPage: (pdfPage: number) => void;
}

export function FacultyDashboard({
  token,
  user,
  authStatus,
  groqApiKey,
  onChangeGroqApiKey,
  onRefreshStatus,
  onLogout,
  onOpenPortal,
  onOpenPdfPage,
}: FacultyDashboardProps) {
  const isAdmin = user.facultyRole === 'admin';
  const [activeTab, setActiveTab] = useState<FacultyTab>('dashboard');
  const [profile, setProfile] = useState<FacultyRecord | null>(null);
  const [summary, setSummary] = useState<FacultySummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [assistantStudentId, setAssistantStudentId] = useState('');
  const [searchSeed, setSearchSeed] = useState('');
  const [error, setError] = useState<string | null>(null);

  const navItems: Array<ShellNavItem & { adminOnly?: boolean }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'profile', label: 'Profile', icon: User },
    { key: 'records', label: 'Student Records', icon: Search },
    { key: 'manage', label: 'Add Students or Faculty', icon: UserPlus, adminOnly: true },
    { key: 'documents', label: 'Document Index', icon: FileUp, adminOnly: true },
    { key: 'audit', label: 'Audit Log', icon: ClipboardList, adminOnly: true },
    { key: 'assistant', label: 'AI Academic Assistant', icon: MessageSquareText },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin);

  const loadSummary = useCallback(async () => {
    try {
      const data = await apiRequest<FacultySummary>('/api/faculty/summary', { token });
      setSummary(data);
    } catch {
      // summary is optional enhancement
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ faculty: FacultyRecord }>('/api/faculty/me', { token }),
      apiRequest<FacultySummary>('/api/faculty/summary', { token }),
    ])
      .then(([facRes, sumRes]) => {
        if (active) {
          setProfile(facRes.faculty);
          setSummary(sumRes);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Unable to load faculty data.');
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const loadAuditLogs = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await apiRequest<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs', { token });
      setAuditLogs(res.logs);
    } catch {
      // ignore if unauthorized
    }
  }, [token, isAdmin]);

  useEffect(() => {
    if (activeTab === 'audit' && isAdmin) {
      loadAuditLogs();
    }
    if (activeTab === 'dashboard') {
      loadSummary();
    }
  }, [activeTab, isAdmin, loadAuditLogs, loadSummary]);

  const pageMeta: Record<FacultyTab, { title: string; description: string }> = {
    dashboard: {
      title: 'Faculty Overview',
      description: isAdmin
        ? 'Real-time summary of CSV student/faculty records, regulations index, and recent admin activity.'
        : 'Read-only faculty overview and quick student search.',
    },
    profile: {
      title: 'Faculty Profile',
      description: 'Your authenticated faculty details and assigned permission scope.',
    },
    records: {
      title: 'Student Records',
      description: isAdmin
        ? 'Search students, inspect all academic records, and enter verified updates.'
        : 'Search students and inspect permitted academic records (read-only).',
    },
    manage: {
      title: 'Add Students or Faculty',
      description: 'Create, edit, assign roles, soft-delete, and restore records stored in CSV.',
    },
    documents: {
      title: 'Document Index',
      description: 'Upload and re-index the authoritative KLH_Document.pdf regulations handbook.',
    },
    audit: {
      title: 'Audit Log',
      description: 'Timestamped log of administrative record changes and document indexing events.',
    },
    assistant: {
      title: 'AI Academic Assistant',
      description: 'Query KLH regulations with section/page citations and optional student context.',
    },
  };

  return (
    <AppShell
      portalLabel="Faculty Portal"
      userName={profile?.name || user.name}
      userId={user.userId}
      roleLabel={isAdmin ? 'Admin Faculty' : 'Non-admin Faculty'}
      navItems={visibleNav}
      activeKey={activeTab}
      onSelectKey={(k) => setActiveTab(k as FacultyTab)}
      onOpenPortal={onOpenPortal}
      onOpenProfile={() => setActiveTab('profile')}
      onLogout={onLogout}
      searchPlaceholder="Jump to student ID…"
      onGlobalSearch={(q) => {
        setSearchSeed(q);
        setActiveTab('records');
      }}
      pageTitle={pageMeta[activeTab].title}
      pageDescription={pageMeta[activeTab].description}
    >
      {error ? (
        <div
          role="alert"
          className="mb-6 border border-red-200 bg-red-50 text-red-800 text-sm rounded-md px-4 py-3"
        >
          {error}
        </div>
      ) : null}

      {activeTab === 'dashboard' ? (
        <div className="space-y-6">
          {/* Summary metrics from real CSV storage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Active Students</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {summary ? summary.active_student_count : '…'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {summary
                  ? `${summary.students_with_profiles} with profile details entered`
                  : 'Loading from students.csv'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Attendance Populated</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {summary ? summary.students_with_attendance : '…'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Student(s) with recorded attendance rows
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Indexed Regulations</p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {summary?.document ? `${summary.document.page_count}p` : 'None'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {summary?.document
                  ? `${summary.document.chunk_count} searchable chunks`
                  : 'Upload KLH_Document.pdf'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">
                {isAdmin ? 'Active Faculty' : 'Access Level'}
              </p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {isAdmin ? (summary?.active_faculty_count ?? '…') : 'Read-Only'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isAdmin ? 'Accounts stored in faculty.csv' : 'Non-admin Faculty permissions'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Quick Actions */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                Faculty Actions
              </h2>
              <div className="mt-2 divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={() => setActiveTab('records')}
                  className="w-full py-3 flex items-center justify-between text-left hover:text-[#9B1C2E]"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">Search Student Records</p>
                    <p className="text-xs text-slate-500">Retrieve attendance, grades, enrollments &amp; history</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
                {isAdmin ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab('manage')}
                      className="w-full py-3 flex items-center justify-between text-left hover:text-[#9B1C2E]"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">Manage Students &amp; Faculty</p>
                        <p className="text-xs text-slate-500">Add, edit roles, soft-delete, or restore</p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('documents')}
                      className="w-full py-3 flex items-center justify-between text-left hover:text-[#9B1C2E]"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">Manage Regulations PDF</p>
                        <p className="text-xs text-slate-500">Upload or re-index KLH_Document.pdf</p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => setActiveTab('assistant')}
                  className="w-full py-3 flex items-center justify-between text-left hover:text-[#9B1C2E]"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">Open AI Rules Assistant</p>
                    <p className="text-xs text-slate-500">Check rules with page and section citations</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
            </div>

            {/* Recent Administrative Activity (Admin only) or Role Summary */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
              {isAdmin ? (
                <>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Recent Administrative Activity
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('audit')}
                      className="text-xs font-medium text-[#9B1C2E] hover:underline"
                    >
                      View full log
                    </button>
                  </div>
                  {summary && summary.recent_audit_logs.length > 0 ? (
                    <div className="mt-2 divide-y divide-slate-100">
                      {summary.recent_audit_logs.map((log) => (
                        <div key={log.log_id} className="py-2.5 flex items-baseline justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900">
                              <span className="font-mono">{log.action}</span>
                              <span className="mx-1.5 text-slate-400">·</span>
                              <span className="text-slate-600">{log.target_type}: {log.target_id}</span>
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">{log.details}</p>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                            {new Date(log.timestamp).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-xs text-slate-500">
                      No administrative changes logged yet.
                    </p>
                  )}
                </>
              ) : (
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                    Non-admin Faculty Permissions
                  </h2>
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                    You have read-only access to search student profiles and inspect attendance,
                    grades, enrollments, and academic history. Adding, editing, or removing student
                    and faculty records is restricted to Admin Faculty and enforced by the backend
                    API.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : activeTab === 'profile' ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5">
            <div>
              <dt className="text-xs font-medium text-slate-500">Faculty ID</dt>
              <dd className="mt-1 text-sm font-mono font-semibold text-slate-900">
                {profile?.faculty_id || user.userId}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Name</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">
                {profile?.name || user.name}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Faculty Role</dt>
              <dd className="mt-1 text-sm font-medium text-[#9B1C2E]">
                {isAdmin ? 'Admin Faculty' : 'Non-admin Faculty'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Department</dt>
              <dd className="mt-1 text-sm text-slate-800">{profile?.department || 'Not specified'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Designation</dt>
              <dd className="mt-1 text-sm text-slate-800">{profile?.designation || 'Not specified'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Email</dt>
              <dd className="mt-1 text-sm text-slate-800">{profile?.email || 'Not specified'}</dd>
            </div>
          </dl>

          <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
            {isAdmin
              ? 'Permissions: View/search/add/edit/soft-delete students and faculty, assign faculty roles, enter student academic records, upload KLH_Document.pdf, and inspect audit logs.'
              : 'Permissions: Search and view student profiles, attendance, grades, enrollments, and academic history (read-only). Cannot add, edit, or remove records or change roles.'}
          </div>
        </div>
      ) : activeTab === 'manage' && isAdmin ? (
        <AdminManageUsersPanel
          token={token}
          currentFacultyId={user.userId}
          onDataChanged={() => {
            loadAuditLogs();
            loadSummary();
          }}
        />
      ) : activeTab === 'records' ? (
        <FacultyStudentRecordsPanel
          key={searchSeed}
          token={token}
          isAdmin={isAdmin}
          initialQuery={searchSeed}
          onSelectStudentForAssistant={(studentId) => {
            setAssistantStudentId(studentId);
            setActiveTab('assistant');
          }}
        />
      ) : activeTab === 'documents' && isAdmin ? (
        <AdminDocumentPanel
          token={token}
          documentMeta={authStatus.document}
          onDocumentUpdated={async () => {
            await onRefreshStatus();
            await loadSummary();
          }}
        />
      ) : activeTab === 'audit' && isAdmin ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No administrative actions recorded yet.</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">Timestamp</th>
                  <th className="py-3 px-4 whitespace-nowrap">Actor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Action</th>
                  <th className="py-3 px-4 whitespace-nowrap">Target</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.log_id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-900 whitespace-nowrap">
                      {log.actor_id} ({log.actor_role})
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {log.target_type}: {log.target_id}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <AcademicAssistantPanel
          token={token}
          accountType="faculty"
          documentMeta={authStatus.document}
          groqApiKey={groqApiKey}
          onChangeGroqApiKey={onChangeGroqApiKey}
          allowedModels={authStatus.allowedGroqModels}
          defaultModel={authStatus.defaultGroqModel}
          targetStudentId={assistantStudentId}
          onOpenPdfPage={onOpenPdfPage}
        />
      )}
    </AppShell>
  );
}

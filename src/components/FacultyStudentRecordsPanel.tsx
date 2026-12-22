import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { ApiError, apiRequest } from '../api.ts';
import type { StudentBundle, StudentRecord } from '../types.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { ToastBanner, type ToastMessage } from './ToastBanner.tsx';
import { StudentRecordTabs, type StudentTabKey } from './StudentRecordTabs.tsx';

interface FacultyStudentRecordsPanelProps {
  token: string;
  isAdmin: boolean;
  initialQuery?: string;
  onSelectStudentForAssistant?: (studentId: string) => void;
}

const RECORD_TABS: Array<{ key: StudentTabKey; label: string }> = [
  { key: 'students', label: 'Profile' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'grades', label: 'Grades' },
  { key: 'enrollments', label: 'Enrollments' },
  { key: 'academic_history', label: 'Academic History' },
];

export function FacultyStudentRecordsPanel({
  token,
  isAdmin,
  initialQuery = '',
  onSelectStudentForAssistant,
}: FacultyStudentRecordsPanelProps) {
  const [query, setQuery] = useState(initialQuery);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [bundle, setBundle] = useState<StudentBundle | null>(null);
  const [activeTab, setActiveTab] = useState<StudentTabKey>('students');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    type: 'attendance' | 'grades' | 'enrollments' | 'academic-history';
    recordId: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text });
  }, []);

  // Admin edit profile form state
  const [profileDraft, setProfileDraft] = useState({
    name: '',
    email: '',
    branch: '',
    program: '',
    semester: '',
    section: '',
    academic_year: '',
    admission_year: '',
    phone: '',
    password: '',
  });

  // Admin add-record forms
  const [attForm, setAttForm] = useState({
    semester: '',
    course_code: '',
    course_name: '',
    classes_conducted: '',
    classes_attended: '',
    condonation_status: 'None',
    remarks: '',
  });
  const [gradeForm, setGradeForm] = useState({
    semester: '',
    course_code: '',
    course_name: '',
    credits: '',
    grade: '',
    grade_points: '',
    result_status: 'Pass',
    exam_type: 'Regular',
  });
  const [enrForm, setEnrForm] = useState({
    semester: '',
    academic_year: '',
    course_code: '',
    course_name: '',
    credits: '',
    course_type: 'Core',
    enrollment_status: 'Registered',
  });
  const [histForm, setHistForm] = useState({
    semester: '',
    academic_year: '',
    credits_registered: '',
    credits_earned: '',
    sgpa: '',
    cgpa: '',
    active_backlogs: '0',
    promotion_status: '',
    remarks: '',
  });

  const loadStudents = useCallback(
    async (searchText: string) => {
      setLoadingList(true);
      try {
        const res = await apiRequest<{ students: StudentRecord[] }>(
          `/api/faculty/students?q=${encodeURIComponent(searchText)}`,
          { token }
        );
        setStudents(res.students);
        setSelectedId((prev) => {
          if (prev && res.students.some((s) => s.student_id === prev)) return prev;
          return res.students.length > 0 ? res.students[0].student_id : '';
        });
      } catch (err) {
        showToast('error', err instanceof ApiError ? err.message : 'Unable to search students.');
      } finally {
        setLoadingList(false);
      }
    },
    [token, showToast]
  );

  const loadBundle = useCallback(
    async (studentId: string) => {
      if (!studentId) {
        setBundle(null);
        return;
      }
      setLoadingBundle(true);
      try {
        const data = await apiRequest<StudentBundle>(
          `/api/faculty/students/${encodeURIComponent(studentId)}/records`,
          { token }
        );
        setBundle(data);
        setProfileDraft({
          name: data.student.name || '',
          email: data.student.email || '',
          branch: data.student.branch || '',
          program: data.student.program || '',
          semester: data.student.semester || '',
          section: data.student.section || '',
          academic_year: data.student.academic_year || '',
          admission_year: data.student.admission_year || '',
          phone: data.student.phone || '',
          password: '',
        });
      } catch (err) {
        showToast('error', err instanceof ApiError ? err.message : 'Unable to load student records.');
        setBundle(null);
      } finally {
        setLoadingBundle(false);
      }
    },
    [token, showToast]
  );

  useEffect(() => {
    setQuery(initialQuery);
    loadStudents(initialQuery);
  }, [initialQuery, loadStudents]);

  useEffect(() => {
    if (selectedId) {
      loadBundle(selectedId);
    }
  }, [selectedId, loadBundle]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    loadStudents(query);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      const payload: Record<string, string> = { ...profileDraft };
      if (!payload.password) delete payload.password;
      await apiRequest(`/api/admin/students/${encodeURIComponent(selectedId)}`, {
        method: 'PATCH',
        token,
        body: payload,
      });
      showToast('success', `Saved profile updates for ${selectedId}.`);
      setProfileDraft((p) => ({ ...p, password: '' }));
      await Promise.all([loadBundle(selectedId), loadStudents(query)]);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'Unable to save profile.');
    }
  };

  const handleAddRecord = async (
    endpoint: string,
    body: Record<string, string>,
    reset: () => void,
    label: string
  ) => {
    if (!selectedId) return;
    try {
      await apiRequest(`/api/admin/students/${encodeURIComponent(selectedId)}/${endpoint}`, {
        method: 'POST',
        token,
        body,
      });
      showToast('success', `Added ${label} entry for ${selectedId}.`);
      reset();
      await loadBundle(selectedId);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : `Unable to add ${label}.`);
    }
  };

  const requestDeleteRecord = (
    type: 'attendance' | 'grades' | 'enrollments' | 'academic-history',
    recordId: string
  ) => {
    setPendingDelete({ type, recordId });
  };

  const confirmDeleteRecord = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/${pendingDelete.type}/${encodeURIComponent(pendingDelete.recordId)}`, {
        method: 'DELETE',
        token,
      });
      showToast('success', 'Record removed (soft-deleted and recorded in audit log).');
      setPendingDelete(null);
      await loadBundle(selectedId);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'Unable to remove record.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Searchable Student List */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, name, or branch"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-700 rounded-md whitespace-nowrap"
          >
            Find
          </button>
        </form>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-96 overflow-y-auto">
          {loadingList ? (
            <p className="p-4 text-xs text-slate-500">Searching students…</p>
          ) : students.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No matching students found.</p>
          ) : (
            students.map((s) => {
              const isSelected = s.student_id === selectedId;
              return (
                <button
                  key={s.student_id}
                  type="button"
                  onClick={() => setSelectedId(s.student_id)}
                  className={`w-full text-left px-3.5 py-2.5 transition-colors ${
                    isSelected ? 'bg-[#FDF2F4]' : 'hover:bg-slate-50'
                  }`}
                >
                  <p
                    className={`font-mono tabular-nums text-xs font-semibold ${
                      isSelected ? 'text-[#9B1C2E]' : 'text-slate-900'
                    }`}
                  >
                    {s.student_id}
                  </p>
                  <p className={`text-xs truncate ${s.name ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                    {s.name || 'Name not yet recorded'}
                  </p>
                  {s.branch || s.semester ? (
                    <p className="text-[11px] text-slate-500">
                      {[s.branch, s.semester ? `Sem ${s.semester}` : ''].filter(Boolean).join(' · ')}
                    </p>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Selected Student Detail */}
      <div className="lg:col-span-8 space-y-5 min-w-0">

        {loadingBundle ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-500">
            Loading student records…
          </div>
        ) : bundle ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {RECORD_TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === t.key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {onSelectStudentForAssistant ? (
                <button
                  type="button"
                  onClick={() => onSelectStudentForAssistant(bundle.student.student_id)}
                  className="text-xs font-medium text-[#9B1C2E] hover:underline whitespace-nowrap shrink-0"
                >
                  Ask Assistant about this student
                </button>
              ) : null}
            </div>

            <StudentRecordTabs
              activeTab={activeTab}
              bundle={bundle}
              canDelete={isAdmin}
              onDeleteRecord={isAdmin ? requestDeleteRecord : undefined}
            />

            {/* Admin-only Data Entry Forms */}
            {isAdmin && activeTab === 'students' ? (
              <form
                onSubmit={handleSaveProfile}
                className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
              >
                <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                  Update Student Profile & Login Password (Admin Only)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {[
                    { key: 'name', label: 'Full Name' },
                    { key: 'email', label: 'Email' },
                    { key: 'program', label: 'Program' },
                    { key: 'branch', label: 'Branch' },
                    { key: 'semester', label: 'Semester' },
                    { key: 'section', label: 'Section' },
                    { key: 'academic_year', label: 'Academic Year' },
                    { key: 'admission_year', label: 'Admission Year' },
                    { key: 'phone', label: 'Phone' },
                  ].map((field) => (
                    <div key={field.key}>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        {field.label}
                      </label>
                      <input
                        type="text"
                        value={profileDraft[field.key as keyof typeof profileDraft]}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, [field.key]: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                      />
                    </div>
                  ))}
                  <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-slate-100">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Set / Reset Student Password (optional, min 8 characters)
                    </label>
                    <input
                      type="password"
                      minLength={8}
                      value={profileDraft.password}
                      onChange={(e) => setProfileDraft({ ...profileDraft, password: e.target.value })}
                      placeholder="Leave blank to keep existing password"
                      className="w-full sm:w-80 px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md transition-colors"
                  >
                    Save Student Profile
                  </button>
                </div>
              </form>
            ) : null}

            {isAdmin && activeTab === 'attendance' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddRecord(
                    'attendance',
                    attForm,
                    () =>
                      setAttForm({
                        semester: '',
                        course_code: '',
                        course_name: '',
                        classes_conducted: '',
                        classes_attended: '',
                        condonation_status: 'None',
                        remarks: '',
                      }),
                    'attendance'
                  );
                }}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Plus className="w-4 h-4 text-[#9B1C2E]" /> Add Attendance Entry
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input required placeholder="Semester (e.g., 3)" value={attForm.semester} onChange={(e) => setAttForm({ ...attForm, semester: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  <input required placeholder="Course Code" value={attForm.course_code} onChange={(e) => setAttForm({ ...attForm, course_code: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input required placeholder="Course Name" value={attForm.course_name} onChange={(e) => setAttForm({ ...attForm, course_name: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  <input required type="number" min={1} placeholder="Classes Conducted" value={attForm.classes_conducted} onChange={(e) => setAttForm({ ...attForm, classes_conducted: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input required type="number" min={0} placeholder="Classes Attended" value={attForm.classes_attended} onChange={(e) => setAttForm({ ...attForm, classes_attended: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Condonation Status" value={attForm.condonation_status} onChange={(e) => setAttForm({ ...attForm, condonation_status: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md">
                    Add Attendance
                  </button>
                </div>
              </form>
            ) : null}

            {isAdmin && activeTab === 'grades' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddRecord(
                    'grades',
                    gradeForm,
                    () =>
                      setGradeForm({
                        semester: '',
                        course_code: '',
                        course_name: '',
                        credits: '',
                        grade: '',
                        grade_points: '',
                        result_status: 'Pass',
                        exam_type: 'Regular',
                      }),
                    'grade'
                  );
                }}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Plus className="w-4 h-4 text-[#9B1C2E]" /> Add Grade Entry
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input required placeholder="Semester" value={gradeForm.semester} onChange={(e) => setGradeForm({ ...gradeForm, semester: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  <input required placeholder="Course Code" value={gradeForm.course_code} onChange={(e) => setGradeForm({ ...gradeForm, course_code: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input required placeholder="Course Name" value={gradeForm.course_name} onChange={(e) => setGradeForm({ ...gradeForm, course_name: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md sm:col-span-2" />
                  <input placeholder="Credits" value={gradeForm.credits} onChange={(e) => setGradeForm({ ...gradeForm, credits: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Letter Grade" value={gradeForm.grade} onChange={(e) => setGradeForm({ ...gradeForm, grade: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Grade Points" value={gradeForm.grade_points} onChange={(e) => setGradeForm({ ...gradeForm, grade_points: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Result (Pass/Fail)" value={gradeForm.result_status} onChange={(e) => setGradeForm({ ...gradeForm, result_status: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md">
                    Add Grade
                  </button>
                </div>
              </form>
            ) : null}

            {isAdmin && activeTab === 'enrollments' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddRecord(
                    'enrollments',
                    enrForm,
                    () =>
                      setEnrForm({
                        semester: '',
                        academic_year: '',
                        course_code: '',
                        course_name: '',
                        credits: '',
                        course_type: 'Core',
                        enrollment_status: 'Registered',
                      }),
                    'enrollment'
                  );
                }}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Plus className="w-4 h-4 text-[#9B1C2E]" /> Add Enrollment Entry
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input required placeholder="Semester" value={enrForm.semester} onChange={(e) => setEnrForm({ ...enrForm, semester: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  <input placeholder="Academic Year" value={enrForm.academic_year} onChange={(e) => setEnrForm({ ...enrForm, academic_year: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input required placeholder="Course Code" value={enrForm.course_code} onChange={(e) => setEnrForm({ ...enrForm, course_code: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input required placeholder="Course Name" value={enrForm.course_name} onChange={(e) => setEnrForm({ ...enrForm, course_name: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md sm:col-span-2" />
                  <input placeholder="Credits" value={enrForm.credits} onChange={(e) => setEnrForm({ ...enrForm, credits: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Course Type (Core/Minor)" value={enrForm.course_type} onChange={(e) => setEnrForm({ ...enrForm, course_type: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  <input placeholder="Status (Registered/Dropped)" value={enrForm.enrollment_status} onChange={(e) => setEnrForm({ ...enrForm, enrollment_status: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md">
                    Add Enrollment
                  </button>
                </div>
              </form>
            ) : null}

            {isAdmin && activeTab === 'academic_history' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddRecord(
                    'academic-history',
                    histForm,
                    () =>
                      setHistForm({
                        semester: '',
                        academic_year: '',
                        credits_registered: '',
                        credits_earned: '',
                        sgpa: '',
                        cgpa: '',
                        active_backlogs: '0',
                        promotion_status: '',
                        remarks: '',
                      }),
                    'academic history'
                  );
                }}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Plus className="w-4 h-4 text-[#9B1C2E]" /> Add Semester History Entry
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input required placeholder="Semester" value={histForm.semester} onChange={(e) => setHistForm({ ...histForm, semester: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  <input placeholder="Academic Year" value={histForm.academic_year} onChange={(e) => setHistForm({ ...histForm, academic_year: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Credits Reg." value={histForm.credits_registered} onChange={(e) => setHistForm({ ...histForm, credits_registered: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Credits Earned" value={histForm.credits_earned} onChange={(e) => setHistForm({ ...histForm, credits_earned: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="SGPA" value={histForm.sgpa} onChange={(e) => setHistForm({ ...histForm, sgpa: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="CGPA" value={histForm.cgpa} onChange={(e) => setHistForm({ ...histForm, cgpa: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Active Backlogs" value={histForm.active_backlogs} onChange={(e) => setHistForm({ ...histForm, active_backlogs: e.target.value })} className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md" />
                  <input placeholder="Promotion Status" value={histForm.promotion_status} onChange={(e) => setHistForm({ ...histForm, promotion_status: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md">
                    Add Semester History
                  </button>
                </div>
              </form>
            ) : null}
          </>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            Select a student ID from the left panel to inspect their academic records.
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Remove academic record?"
        description="This will soft-delete the selected record and log the action in the audit log. It will no longer appear in student views or calculations."
        confirmLabel="Remove Record"
        busy={deleting}
        onConfirm={confirmDeleteRecord}
        onCancel={() => setPendingDelete(null)}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

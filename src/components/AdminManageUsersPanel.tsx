import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, RotateCcw, Search, Trash2, UserPlus } from 'lucide-react';
import { ApiError, apiRequest } from '../api.ts';
import type { FacultyRecord, FacultyRole, StudentRecord } from '../types.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { ToastBanner, type ToastMessage } from './ToastBanner.tsx';

interface AdminManageUsersPanelProps {
  token: string;
  currentFacultyId: string;
  onDataChanged?: () => void;
}

export function AdminManageUsersPanel({
  token,
  currentFacultyId,
  onDataChanged,
}: AdminManageUsersPanelProps) {
  const [subTab, setSubTab] = useState<'students' | 'faculty'>('students');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [faculty, setFaculty] = useState<FacultyRecord[]>([]);
  const [showDeleted, setShowDeleted] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'student' | 'faculty';
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Edit faculty state
  const [editingFaculty, setEditingFaculty] = useState<FacultyRecord | null>(null);
  const [editFacultyDraft, setEditFacultyDraft] = useState({
    name: '',
    email: '',
    department: '',
    designation: '',
    role: 'non_admin' as FacultyRole,
    password: '',
  });

  // Add student form
  const [newStudent, setNewStudent] = useState({
    student_id: '',
    name: '',
    email: '',
    branch: '',
    program: '',
    semester: '',
    section: '',
    password: '',
  });

  // Add faculty form
  const [newFaculty, setNewFaculty] = useState({
    faculty_id: '',
    name: '',
    email: '',
    department: '',
    designation: '',
    role: 'non_admin' as FacultyRole,
    password: '',
  });

  const notify = (kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text });
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, fRes] = await Promise.all([
        apiRequest<{ students: StudentRecord[] }>(
          `/api/faculty/students?include_deleted=${showDeleted}`,
          { token }
        ),
        apiRequest<{ faculty: FacultyRecord[] }>(
          `/api/admin/faculty?include_deleted=${showDeleted}`,
          { token }
        ),
      ]);
      setStudents(sRes.students);
      setFaculty(fRes.faculty);
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Unable to load records.');
    } finally {
      setLoading(false);
    }
  }, [token, showDeleted]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddStudent = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/students', {
        method: 'POST',
        token,
        body: newStudent,
      });
      notify('success', `Student ${newStudent.student_id} added successfully.`);
      setNewStudent({
        student_id: '',
        name: '',
        email: '',
        branch: '',
        program: '',
        semester: '',
        section: '',
        password: '',
      });
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Failed to add student.');
    }
  };

  const handleAddFaculty = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/faculty', {
        method: 'POST',
        token,
        body: newFaculty,
      });
      notify('success', `Faculty ${newFaculty.faculty_id} added successfully.`);
      setNewFaculty({
        faculty_id: '',
        name: '',
        email: '',
        department: '',
        designation: '',
        role: 'non_admin',
        password: '',
      });
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Failed to add faculty.');
    }
  };

  const openEditFaculty = (member: FacultyRecord) => {
    setEditingFaculty(member);
    setEditFacultyDraft({
      name: member.name || '',
      email: member.email || '',
      department: member.department || '',
      designation: member.designation || '',
      role: member.role,
      password: '',
    });
  };

  const handleSaveFacultyEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingFaculty) return;
    try {
      const payload: Record<string, string> = { ...editFacultyDraft };
      if (!payload.password) delete payload.password;
      await apiRequest(`/api/admin/faculty/${encodeURIComponent(editingFaculty.faculty_id)}`, {
        method: 'PATCH',
        token,
        body: payload,
      });
      notify('success', `Updated faculty profile for ${editingFaculty.faculty_id}.`);
      setEditingFaculty(null);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Unable to update faculty member.');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const endpoint =
        pendingDelete.kind === 'student'
          ? `/api/admin/students/${encodeURIComponent(pendingDelete.id)}`
          : `/api/admin/faculty/${encodeURIComponent(pendingDelete.id)}`;
      await apiRequest(endpoint, { method: 'DELETE', token });
      notify(
        'success',
        `Soft-deleted ${pendingDelete.kind} ${pendingDelete.id}. Toggle "Show soft-deleted" to restore.`
      );
      setPendingDelete(null);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Unable to remove record.');
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (kind: 'student' | 'faculty', id: string) => {
    try {
      const endpoint =
        kind === 'student'
          ? `/api/admin/students/${encodeURIComponent(id)}/restore`
          : `/api/admin/faculty/${encodeURIComponent(id)}/restore`;
      await apiRequest(endpoint, { method: 'POST', token });
      notify('success', `Restored ${kind} ${id}.`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Unable to restore record.');
    }
  };

  const handleRoleChange = async (member: FacultyRecord, role: FacultyRole) => {
    try {
      await apiRequest(`/api/admin/faculty/${encodeURIComponent(member.faculty_id)}`, {
        method: 'PATCH',
        token,
        body: { role },
      });
      notify(
        'success',
        `Role for ${member.faculty_id} changed to ${role === 'admin' ? 'Admin Faculty' : 'Non-admin Faculty'}.`
      );
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Unable to update role.');
    }
  };

  const normalizedFilter = filterText.trim().toLowerCase();
  const visibleStudents = students.filter((s) => {
    if (!normalizedFilter) return true;
    return (
      s.student_id.toLowerCase().includes(normalizedFilter) ||
      s.name.toLowerCase().includes(normalizedFilter) ||
      s.branch.toLowerCase().includes(normalizedFilter)
    );
  });
  const visibleFaculty = faculty.filter((f) => {
    if (!normalizedFilter) return true;
    return (
      f.faculty_id.toLowerCase().includes(normalizedFilter) ||
      f.name.toLowerCase().includes(normalizedFilter) ||
      f.department.toLowerCase().includes(normalizedFilter)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setSubTab('students');
              setEditingFaculty(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'students'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Students ({students.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('faculty')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'faculty'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Faculty ({faculty.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Filter ${subTab}…`}
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/20 focus:border-[#9B1C2E]"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={showDeleted}
              onChange={(e) => setShowDeleted(e.target.checked)}
              className="rounded border-slate-300 text-[#9B1C2E] focus:ring-[#9B1C2E]"
            />
            Show soft-deleted
          </label>
        </div>
      </div>

      {subTab === 'students' ? (
        <div className="space-y-6">
          <form onSubmit={handleAddStudent} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <UserPlus className="w-4 h-4 text-[#9B1C2E]" />
              <h3 className="text-sm font-semibold text-slate-900">Add New Student</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Student ID *</label>
                <input type="text" required value={newStudent.student_id} onChange={(e) => setNewStudent({ ...newStudent, student_id: e.target.value })} placeholder="2710030002" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
                <input type="text" value={newStudent.name} onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })} placeholder="Leave blank if unknown" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Branch</label>
                <input type="text" value={newStudent.branch} onChange={(e) => setNewStudent({ ...newStudent, branch: e.target.value })} placeholder="e.g., AI & DS" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Semester</label>
                <input type="text" value={newStudent.semester} onChange={(e) => setNewStudent({ ...newStudent, semester: e.target.value })} placeholder="e.g., 3" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Program</label>
                <input type="text" value={newStudent.program} onChange={(e) => setNewStudent({ ...newStudent, program: e.target.value })} placeholder="e.g., B.Tech" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Section</label>
                <input type="text" value={newStudent.section} onChange={(e) => setNewStudent({ ...newStudent, section: e.target.value })} placeholder="e.g., A" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                <input type="email" value={newStudent.email} onChange={(e) => setNewStudent({ ...newStudent, email: e.target.value })} placeholder="student@klh.edu.in" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Portal Password (optional)</label>
                <input type="password" minLength={8} value={newStudent.password} onChange={(e) => setNewStudent({ ...newStudent, password: e.target.value })} placeholder="Min 8 chars" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md transition-colors">
                Add Student
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading students…</div>
            ) : visibleStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No matching students found.</div>
            ) : (
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4">Semester</th>
                    <th className="py-3 px-4">Login Status</th>
                    <th className="py-3 px-4">Record Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleStudents.map((s) => (
                    <tr key={s.student_id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900">{s.student_id}</td>
                      <td className={`py-3 px-4 ${s.name ? 'text-slate-800' : 'text-slate-400 italic'}`}>
                        {s.name || 'Not yet recorded'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{s.branch || '—'}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{s.semester || '—'}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{s.has_password ? 'Password set' : 'Not set'}</td>
                      <td className="py-3 px-4 text-xs">
                        {s.is_deleted === 'true' ? (
                          <span className="text-red-700 font-medium">Removed</span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Active</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {s.is_deleted === 'true' ? (
                          <button
                            type="button"
                            onClick={() => handleRestore('student', s.student_id)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'student',
                                id: s.student_id,
                                label: s.name || s.student_id,
                              })
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-red-700 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Edit faculty form when selected */}
          {editingFaculty ? (
            <form onSubmit={handleSaveFacultyEdit} className="bg-white border border-[#9B1C2E]/40 rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">
                  Edit Faculty: <span className="font-mono">{editingFaculty.faculty_id}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingFaculty(null)}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Full Name *</label>
                  <input required value={editFacultyDraft.name} onChange={(e) => setEditFacultyDraft({ ...editFacultyDraft, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                  <input value={editFacultyDraft.department} onChange={(e) => setEditFacultyDraft({ ...editFacultyDraft, department: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Designation</label>
                  <input value={editFacultyDraft.designation} onChange={(e) => setEditFacultyDraft({ ...editFacultyDraft, designation: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input type="email" value={editFacultyDraft.email} onChange={(e) => setEditFacultyDraft({ ...editFacultyDraft, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
                  <select value={editFacultyDraft.role} onChange={(e) => setEditFacultyDraft({ ...editFacultyDraft, role: e.target.value as FacultyRole })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    <option value="non_admin">Non-admin Faculty</option>
                    <option value="admin">Admin Faculty</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Reset Password (optional)</label>
                  <input type="password" minLength={8} value={editFacultyDraft.password} onChange={(e) => setEditFacultyDraft({ ...editFacultyDraft, password: e.target.value })} placeholder="Leave blank to keep" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingFaculty(null)} className="py-2 px-4 border border-slate-300 text-xs font-medium rounded-md">
                  Cancel
                </button>
                <button type="submit" className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md">
                  Save Changes
                </button>
              </div>
            </form>
          ) : null}

          <form onSubmit={handleAddFaculty} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <UserPlus className="w-4 h-4 text-[#9B1C2E]" />
              <h3 className="text-sm font-semibold text-slate-900">Add New Faculty Member</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Faculty ID *</label>
                <input type="text" required value={newFaculty.faculty_id} onChange={(e) => setNewFaculty({ ...newFaculty, faculty_id: e.target.value })} placeholder="FAC002" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Full Name *</label>
                <input type="text" required value={newFaculty.name} onChange={(e) => setNewFaculty({ ...newFaculty, name: e.target.value })} placeholder="Dr. R. Rao" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                <input type="text" value={newFaculty.department} onChange={(e) => setNewFaculty({ ...newFaculty, department: e.target.value })} placeholder="AI & DS" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Designation</label>
                <input type="text" value={newFaculty.designation} onChange={(e) => setNewFaculty({ ...newFaculty, designation: e.target.value })} placeholder="Assistant Professor" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                <input type="email" value={newFaculty.email} onChange={(e) => setNewFaculty({ ...newFaculty, email: e.target.value })} placeholder="faculty@klh.edu.in" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Role *</label>
                <select value={newFaculty.role} onChange={(e) => setNewFaculty({ ...newFaculty, role: e.target.value as FacultyRole })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]">
                  <option value="non_admin">Non-admin Faculty (Read-only)</option>
                  <option value="admin">Admin Faculty (Full management)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Initial Password * (min 8 chars)</label>
                <input type="password" required minLength={8} value={newFaculty.password} onChange={(e) => setNewFaculty({ ...newFaculty, password: e.target.value })} placeholder="Set a secure password" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md transition-colors">
                Add Faculty
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading faculty…</div>
            ) : visibleFaculty.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No matching faculty records found.</div>
            ) : (
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Faculty ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Designation</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleFaculty.map((member) => (
                    <tr key={member.faculty_id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-medium text-slate-900">{member.faculty_id}</td>
                      <td className="py-3 px-4 text-slate-800">{member.name}</td>
                      <td className="py-3 px-4 text-slate-600">{member.department || '—'}</td>
                      <td className="py-3 px-4 text-slate-600">{member.designation || '—'}</td>
                      <td className="py-3 px-4">
                        <select
                          value={member.role}
                          disabled={member.is_deleted === 'true'}
                          onChange={(e) => handleRoleChange(member, e.target.value as FacultyRole)}
                          aria-label={`Role for ${member.faculty_id}`}
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white disabled:opacity-50"
                        >
                          <option value="admin">Admin Faculty</option>
                          <option value="non_admin">Non-admin Faculty</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {member.is_deleted === 'true' ? (
                          <span className="text-red-700 font-medium">Removed</span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Active</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {member.is_deleted !== 'true' ? (
                            <button
                              type="button"
                              onClick={() => openEditFaculty(member)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Edit
                            </button>
                          ) : null}
                          {member.faculty_id === currentFacultyId ? (
                            <span className="text-xs text-slate-400">Current</span>
                          ) : member.is_deleted === 'true' ? (
                            <button
                              type="button"
                              onClick={() => handleRestore('faculty', member.faculty_id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Restore
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  kind: 'faculty',
                                  id: member.faculty_id,
                                  label: member.name || member.faculty_id,
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Remove ${pendingDelete?.kind === 'faculty' ? 'Faculty Member' : 'Student Record'}?`}
        description={`This will soft-delete ${pendingDelete?.label || ''} (${pendingDelete?.id || ''}). Records remain recoverable and the action is recorded in the audit log.`}
        confirmLabel="Remove Record"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

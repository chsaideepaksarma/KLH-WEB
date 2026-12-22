import { Trash2 } from 'lucide-react';
import type { StudentBundle } from '../types.ts';
import { EmptyState } from './EmptyState.tsx';

export type StudentTabKey =
  | 'students'
  | 'attendance'
  | 'grades'
  | 'enrollments'
  | 'academic_history';

interface StudentRecordTabsProps {
  activeTab: StudentTabKey;
  bundle: StudentBundle;
  canDelete?: boolean;
  onDeleteRecord?: (
    type: 'attendance' | 'grades' | 'enrollments' | 'academic-history',
    recordId: string
  ) => void;
}

function displayValue(value: string | undefined | null): string {
  if (!value || !String(value).trim()) {
    return 'Not yet recorded';
  }
  return String(value);
}

function isBlank(value: string | undefined | null): boolean {
  return !value || !String(value).trim();
}

export function StudentRecordTabs({
  activeTab,
  bundle,
  canDelete = false,
  onDeleteRecord,
}: StudentRecordTabsProps) {
  const { student, attendance, grades, enrollments, academic_history } = bundle;

  if (activeTab === 'students') {
    const fields: Array<{ label: string; value: string; mono?: boolean }> = [
      { label: 'Student ID', value: student.student_id, mono: true },
      { label: 'Full Name', value: student.name },
      { label: 'University Email', value: student.email },
      { label: 'Program', value: student.program },
      { label: 'Branch / Department', value: student.branch },
      { label: 'Current Semester', value: student.semester, mono: true },
      { label: 'Section', value: student.section, mono: true },
      { label: 'Academic Year', value: student.academic_year, mono: true },
      { label: 'Admission Year', value: student.admission_year, mono: true },
      { label: 'Phone', value: student.phone, mono: true },
    ];

    const populatedCount = fields.slice(1).filter((f) => !isBlank(f.value)).length;

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 pb-5 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {isBlank(student.name) ? `Student ${student.student_id}` : student.name}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                <span className="font-mono tabular-nums">{student.student_id}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{populatedCount} of 9 profile fields populated</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{student.has_password ? 'Portal login enabled' : 'Password not yet set'}</span>
                {student.data_origin === 'synthetic_demo' ? (
                  <>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="text-amber-800 font-medium">Synthetic demo record</span>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5">
            {fields.map((field) => {
              const blank = isBlank(field.value);
              return (
                <div key={field.label}>
                  <dt className="text-xs font-medium text-slate-500">{field.label}</dt>
                  <dd
                    className={`mt-1 text-sm ${
                      blank
                        ? 'text-slate-400 italic'
                        : `text-slate-900 font-medium ${field.mono ? 'font-mono tabular-nums' : ''}`
                    }`}
                  >
                    {displayValue(field.value)}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        {populatedCount === 0 ? (
          <p className="text-xs text-slate-500 leading-relaxed px-1">
            Profile details are not on file yet and will appear here once updated by the Academic Office.
          </p>
        ) : null}
      </div>
    );
  }

  if (activeTab === 'attendance') {
    if (attendance.length === 0) {
      return (
        <EmptyState
          title="No attendance records available"
          description="Course-wise attendance records will appear here once posted by your department."
        />
      );
    }

    const totalConducted = attendance.reduce((s, r) => s + (Number(r.classes_conducted) || 0), 0);
    const totalAttended = attendance.reduce((s, r) => s + (Number(r.classes_attended) || 0), 0);
    const overallPct =
      totalConducted > 0 ? Math.round((totalAttended / totalConducted) * 10000) / 100 : null;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4 bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-sm text-slate-600">
            Recorded classes:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {totalAttended} / {totalConducted}
            </span>
          </div>
          <div className="text-sm text-slate-600">
            Overall recorded attendance:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {overallPct !== null ? `${overallPct.toFixed(2)}%` : 'Unavailable'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Semester</th>
                <th className="py-3 px-4 whitespace-nowrap">Course Code</th>
                <th className="py-3 px-4">Course Name</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Conducted</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Attended</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Percentage</th>
                <th className="py-3 px-4 whitespace-nowrap">Condonation</th>
                {canDelete ? <th className="py-3 px-4 text-right whitespace-nowrap">Action</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendance.map((row) => (
                <tr key={row.record_id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {row.semester || '—'}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-900 font-medium whitespace-nowrap">
                    {row.course_code || '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-700">{row.course_name || '—'}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {row.classes_conducted}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {row.classes_attended}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                    {row.percentage !== null && row.percentage !== undefined
                      ? `${row.percentage.toFixed(2)}%`
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                    {row.condonation_status || 'None'}
                  </td>
                  {canDelete && onDeleteRecord ? (
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRecord('attendance', row.record_id)}
                        className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-700 transition-colors rounded"
                        title="Remove record"
                        aria-label={`Remove attendance record for ${row.course_code}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeTab === 'grades') {
    if (grades.length === 0) {
      return (
        <EmptyState
          title="No grade records available"
          description="Course-wise grades, grade points, and examination results have not been published for this student ID yet."
        />
      );
    }

    const isFailedRow = (row: (typeof grades)[number]): boolean => {
      const g = (row.grade || '').trim().toUpperCase();
      const s = (row.result_status || '').trim();
      return (
        g === 'F' ||
        g === 'AB' ||
        g === 'DT' ||
        /fail|detained|absent|arrear|backlog/i.test(s)
      );
    };

    const isMissingRow = (row: (typeof grades)[number]): boolean => {
      return (
        isBlank(row.grade) &&
        isBlank(row.grade_points) &&
        !isFailedRow(row)
      );
    };

    let totalCredits = 0;
    let weightedSum = 0;
    let missingCount = 0;
    let failedCount = 0;
    for (const row of grades) {
      if (isFailedRow(row)) failedCount += 1;
      else if (isMissingRow(row)) missingCount += 1;
      const c = Number(row.credits);
      const p = Number(row.grade_points);
      if (Number.isFinite(c) && c > 0 && row.grade_points !== '' && Number.isFinite(p)) {
        totalCredits += c;
        weightedSum += c * p;
      }
    }
    const weightedAvg = totalCredits > 0 ? weightedSum / totalCredits : null;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4 bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-sm text-slate-600">
            Credits with grade points:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {totalCredits}
            </span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>
              Weighted GPA:{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {weightedAvg !== null ? weightedAvg.toFixed(2) : 'Unavailable'}
              </span>
            </span>
          </div>
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2">
            <span>
              Failed / Detained:{' '}
              <span className={`font-mono tabular-nums font-semibold ${failedCount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                {failedCount}
              </span>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>
              Missing / Not recorded:{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-700">
                {missingCount}
              </span>
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Semester</th>
                <th className="py-3 px-4 whitespace-nowrap">Course Code</th>
                <th className="py-3 px-4">Course Name</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Credits</th>
                <th className="py-3 px-4 whitespace-nowrap">Grade</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Grade Points</th>
                <th className="py-3 px-4 whitespace-nowrap">Result</th>
                <th className="py-3 px-4 whitespace-nowrap">Exam Type</th>
                {canDelete ? <th className="py-3 px-4 text-right whitespace-nowrap">Action</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {grades.map((row) => {
                const failed = isFailedRow(row);
                const missingGrade = isBlank(row.grade);
                const missingPoints = isBlank(row.grade_points);
                const missingStatus = isBlank(row.result_status);
                const gUpper = (row.grade || '').trim().toUpperCase();
                const derivedStatus = !missingStatus
                  ? row.result_status
                  : gUpper === 'DT'
                    ? 'Detained'
                    : gUpper === 'AB'
                      ? 'Absent'
                      : gUpper === 'F'
                        ? 'Failed'
                        : 'Missing / Not recorded';

                return (
                  <tr
                    key={row.record_id}
                    className={`transition-colors ${failed ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50/70'}`}
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.semester || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {row.course_code || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{row.course_name || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.credits || '—'}
                    </td>
                    <td
                      className={`py-3 px-4 whitespace-nowrap ${
                        missingGrade
                          ? 'text-xs text-slate-400 italic'
                          : failed
                            ? 'font-mono font-semibold text-red-700'
                            : 'font-mono font-semibold text-slate-900'
                      }`}
                    >
                      {missingGrade ? 'Not recorded' : row.grade}
                    </td>
                    <td
                      className={`py-3 px-4 text-right whitespace-nowrap ${
                        missingPoints
                          ? 'text-xs text-slate-400 italic'
                          : failed
                            ? 'font-mono tabular-nums text-red-700 font-medium'
                            : 'font-mono tabular-nums text-slate-700'
                      }`}
                    >
                      {missingPoints ? 'Not recorded' : row.grade_points}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {failed ? (
                        <span className="text-xs font-semibold text-red-700">{derivedStatus}</span>
                      ) : missingStatus ? (
                        <span className="text-xs text-slate-400 italic">Missing / Not recorded</span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-800">{row.result_status}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {row.exam_type || 'Regular'}
                    </td>
                    {canDelete && onDeleteRecord ? (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteRecord('grades', row.record_id)}
                          className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-700 transition-colors rounded"
                          title="Remove record"
                          aria-label={`Remove grade record for ${row.course_code}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {missingCount > 0 ? (
          <p className="text-xs text-slate-500 px-1">
            Rows marked <span className="italic">Missing / Not recorded</span> have not been published yet and are not counted as failed grades.
          </p>
        ) : null}
      </div>
    );
  }

  if (activeTab === 'enrollments') {
    if (enrollments.length === 0) {
      return (
        <EmptyState
          title="No course enrollments recorded"
          description="Current and previous course registrations and credit loads will appear here once entered by Admin Faculty."
        />
      );
    }

    const totalCredits = enrollments
      .filter((r) => !/dropped|withdrawn/i.test(r.enrollment_status || ''))
      .reduce((sum, r) => sum + (Number(r.credits) || 0), 0);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4 bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-sm text-slate-600">
            Total enrollment rows:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {enrollments.length}
            </span>
          </div>
          <div className="text-sm text-slate-600">
            Active registered credits:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {totalCredits}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Semester</th>
                <th className="py-3 px-4 whitespace-nowrap">Academic Year</th>
                <th className="py-3 px-4 whitespace-nowrap">Course Code</th>
                <th className="py-3 px-4">Course Name</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Credits</th>
                <th className="py-3 px-4 whitespace-nowrap">Type</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                {canDelete ? <th className="py-3 px-4 text-right whitespace-nowrap">Action</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {enrollments.map((row) => (
                <tr key={row.record_id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {row.semester || '—'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {row.academic_year || '—'}
                  </td>
                  <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {row.course_code || '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-700">{row.course_name || '—'}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {row.credits || '—'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                    {row.course_type || 'Core'}
                  </td>
                  <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                    {row.enrollment_status || 'Registered'}
                  </td>
                  {canDelete && onDeleteRecord ? (
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRecord('enrollments', row.record_id)}
                        className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-700 transition-colors rounded"
                        title="Remove record"
                        aria-label={`Remove enrollment record for ${row.course_code}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Academic History tab
  if (academic_history.length === 0) {
    return (
      <EmptyState
        title="No academic history available"
        description="Semester-wise SGPA, CGPA, earned credits, and progression records will appear here once entered by Admin Faculty."
      />
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
      <table className="w-full text-sm text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
            <th className="py-3 px-4 whitespace-nowrap">Semester</th>
            <th className="py-3 px-4 whitespace-nowrap">Academic Year</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">Credits Reg.</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">Credits Earned</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">SGPA</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">CGPA</th>
            <th className="py-3 px-4 text-right whitespace-nowrap">Backlogs</th>
            <th className="py-3 px-4 whitespace-nowrap">Progression</th>
            {canDelete ? <th className="py-3 px-4 text-right whitespace-nowrap">Action</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {academic_history.map((row) => (
            <tr key={row.record_id} className="hover:bg-slate-50/70 transition-colors">
              <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                {row.semester || '—'}
              </td>
              <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                {row.academic_year || '—'}
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                {row.credits_registered || '—'}
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                {row.credits_earned || '—'}
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                {row.sgpa || '—'}
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                {row.cgpa || '—'}
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                {row.active_backlogs || '—'}
              </td>
              <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                {row.promotion_status || '—'}
              </td>
              {canDelete && onDeleteRecord ? (
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onDeleteRecord('academic-history', row.record_id)}
                    className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-700 transition-colors rounded"
                    title="Remove record"
                    aria-label={`Remove academic history for semester ${row.semester}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

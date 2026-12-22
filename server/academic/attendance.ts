/**
 * Attendance Eligibility Module.
 *
 * Performs deterministic attendance percentage calculations from real student
 * records in attendance.csv. IMPORTANT: It does NOT invent KLH attendance
 * thresholds (such as 75% or 65%). Any threshold used for eligibility must be
 * passed in from retrieved KLH_Document.pdf evidence.
 */

import type { AttendanceRecord, CalculationResult, RetrievedChunk } from '../types.ts';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes course-wise and overall attendance percentages strictly from data.
 * If regulatory chunks mention explicit percentage thresholds, quotes them
 * verbatim as candidate evidence without inventing hidden constants.
 */
export function evaluateAttendance(
  records: AttendanceRecord[],
  evidenceChunks: RetrievedChunk[]
): CalculationResult {
  if (records.length === 0) {
    return {
      module: 'attendance',
      status: 'missing_record',
      summary:
        'No attendance records are currently stored for this student ID. Only authorized Admin Faculty can enter legitimate attendance data.',
      deterministic_values: { courses_recorded: 0 },
      thresholds_used: [],
      missing_items: ['Course-wise attendance records (classes conducted and classes attended)'],
    };
  }

  let totalConducted = 0;
  let totalAttended = 0;
  let validCourseCount = 0;
  let lowestPct: number | null = null;
  let lowestCourse = '';

  for (const row of records) {
    const conducted = Number(row.classes_conducted);
    const attended = Number(row.classes_attended);
    if (!Number.isFinite(conducted) || conducted <= 0 || !Number.isFinite(attended) || attended < 0) {
      continue;
    }
    const pct = round2((attended / conducted) * 100);
    totalConducted += conducted;
    totalAttended += attended;
    validCourseCount += 1;
    if (lowestPct === null || pct < lowestPct) {
      lowestPct = pct;
      lowestCourse = row.course_code || row.course_name || 'Unknown Course';
    }
  }

  if (validCourseCount === 0) {
    return {
      module: 'attendance',
      status: 'missing_record',
      summary: 'Attendance rows exist, but classes conducted / attended values are incomplete or invalid.',
      deterministic_values: { courses_recorded: records.length, valid_courses: 0 },
      thresholds_used: [],
      missing_items: ['Valid numeric classes_conducted and classes_attended values'],
    };
  }

  const overallPercentage = round2((totalAttended / totalConducted) * 100);

  // Extract explicit percentage figures ONLY from retrieved document chunks.
  const thresholds: CalculationResult['thresholds_used'] = [];
  const pctPattern = /(?:minimum|at least|below|condonation|detention|eligible|attendance)[^.]{0,80}?(\d{2}(?:\.\d+)?)\s*%/gi;
  for (const chunk of evidenceChunks) {
    let match: RegExpExecArray | null;
    pctPattern.lastIndex = 0;
    while ((match = pctPattern.exec(chunk.content)) !== null) {
      thresholds.push({
        name: 'Document attendance percentage reference',
        value: `${match[1]}%`,
        source_page: chunk.page_number,
        source_section: chunk.section_heading,
        evidence_excerpt: match[0].trim(),
      });
      if (thresholds.length >= 4) break;
    }
    if (thresholds.length >= 4) break;
  }

  return {
    module: 'attendance',
    status: thresholds.length > 0 ? 'calculated' : 'insufficient_evidence',
    summary:
      thresholds.length > 0
        ? `Overall recorded attendance is ${overallPercentage}% (${totalAttended}/${totalConducted} classes across ${validCourseCount} courses). Lowest recorded course: ${lowestCourse} at ${lowestPct}%. Threshold evidence from KLH_Document.pdf is attached for comparison.`
        : `Overall recorded attendance is ${overallPercentage}% (${totalAttended}/${totalConducted} classes across ${validCourseCount} courses). Lowest recorded course: ${lowestCourse} at ${lowestPct}%. Eligibility verdict cannot be determined because no attendance threshold evidence was retrieved from KLH_Document.pdf.`,
    deterministic_values: {
      courses_recorded: validCourseCount,
      total_classes_conducted: totalConducted,
      total_classes_attended: totalAttended,
      overall_attendance_percentage: overallPercentage,
      lowest_course: lowestCourse,
      lowest_course_percentage: lowestPct,
    },
    thresholds_used: thresholds,
    missing_items:
      thresholds.length > 0
        ? []
        : ['Attendance eligibility / condonation thresholds from KLH_Document.pdf'],
  };
}

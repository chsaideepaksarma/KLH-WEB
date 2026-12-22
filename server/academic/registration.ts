/**
 * Course Registration and Credit Limits Module.
 *
 * Totals currently enrolled/registered credits strictly from enrollments.csv.
 * Credit minimums/maximums MUST be cited from KLH_Document.pdf — never hardcoded.
 */

import type { CalculationResult, EnrollmentRecord, RetrievedChunk } from '../types.ts';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function evaluateRegistration(
  enrollments: EnrollmentRecord[],
  evidenceChunks: RetrievedChunk[]
): CalculationResult {
  let registeredCredits = 0;
  let activeCount = 0;
  const bySemester: Record<string, number> = {};

  for (const row of enrollments) {
    const credits = Number(row.credits);
    const sem = row.semester || 'Unspecified';
    if (Number.isFinite(credits) && credits > 0) {
      bySemester[sem] = round2((bySemester[sem] || 0) + credits);
      if (!/dropped|withdrawn/i.test(row.enrollment_status || '')) {
        registeredCredits += credits;
        activeCount += 1;
      }
    }
  }

  const thresholds: CalculationResult['thresholds_used'] = [];
  const creditPattern = /(?:minimum|maximum|up to|at least|credit limit|register|load)[^.]{0,90}?(\d{1,3})\s*credits?/gi;
  for (const chunk of evidenceChunks) {
    let match: RegExpExecArray | null;
    creditPattern.lastIndex = 0;
    while ((match = creditPattern.exec(chunk.content)) !== null) {
      thresholds.push({
        name: 'Document credit limit reference',
        value: `${match[1]} credits`,
        source_page: chunk.page_number,
        source_section: chunk.section_heading,
        evidence_excerpt: match[0].trim(),
      });
      if (thresholds.length >= 4) break;
    }
    if (thresholds.length >= 4) break;
  }

  const missing: string[] = [];
  if (enrollments.length === 0) missing.push('Course registration / enrollment records');
  if (thresholds.length === 0) missing.push('Credit limit rules from KLH_Document.pdf');

  return {
    module: 'registration',
    status:
      thresholds.length === 0
        ? 'insufficient_evidence'
        : enrollments.length === 0
          ? 'missing_record'
          : 'calculated',
    summary:
      enrollments.length === 0
        ? 'No course enrollment records are currently stored for this student ID.'
        : `Recorded non-dropped enrollments total ${round2(registeredCredits)} credits across ${activeCount} course(s).`,
    deterministic_values: {
      total_enrollment_rows: enrollments.length,
      active_enrolled_courses: activeCount,
      total_registered_credits: round2(registeredCredits),
    },
    thresholds_used: thresholds,
    missing_items: missing,
  };
}

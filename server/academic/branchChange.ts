/**
 * Branch-Change Eligibility Module.
 *
 * Reads the student's current branch, semester, CGPA, and backlog status from
 * students.csv and academic_history.csv, and compares ONLY against branch-change
 * rules retrieved from KLH_Document.pdf.
 */

import type { AcademicHistoryRecord, CalculationResult, RetrievedChunk, StudentRecord } from '../types.ts';

export function evaluateBranchChange(
  student: StudentRecord | null,
  history: AcademicHistoryRecord[],
  evidenceChunks: RetrievedChunk[]
): CalculationResult {
  const latest = history.length > 0 ? history[history.length - 1] : null;
  const cgpa = latest && latest.cgpa !== '' && Number.isFinite(Number(latest.cgpa)) ? Number(latest.cgpa) : null;
  const backlogs =
    latest && latest.active_backlogs !== '' && Number.isFinite(Number(latest.active_backlogs))
      ? Number(latest.active_backlogs)
      : null;

  const thresholds: CalculationResult['thresholds_used'] = [];
  for (const chunk of evidenceChunks) {
    if (/(branch change|change of branch|sliding|transfer|vacancy|cgpa)/i.test(chunk.content)) {
      thresholds.push({
        name: 'Branch-change regulation excerpt',
        value: 'See excerpt',
        source_page: chunk.page_number,
        source_section: chunk.section_heading,
        evidence_excerpt: chunk.content.slice(0, 280).trim(),
      });
      if (thresholds.length >= 4) break;
    }
  }

  const missing: string[] = [];
  if (!student?.branch) missing.push('Student current branch in students.csv');
  if (cgpa === null) missing.push('Student CGPA in academic_history.csv');
  if (backlogs === null) missing.push('Active backlog count in academic_history.csv');
  if (thresholds.length === 0) missing.push('Branch-change eligibility rules from KLH_Document.pdf');

  return {
    module: 'branch_change',
    status: thresholds.length === 0 ? 'insufficient_evidence' : cgpa === null ? 'missing_record' : 'calculated',
    summary:
      thresholds.length === 0
        ? 'No branch-change eligibility clauses were retrieved from KLH_Document.pdf.'
        : cgpa === null
          ? 'Branch-change rules were retrieved, but student CGPA and academic history are not yet recorded.'
          : `Current recorded branch: ${student?.branch || 'unspecified'}, CGPA: ${cgpa}, active backlogs: ${backlogs ?? 'unavailable'}. Verify eligibility strictly against the cited excerpts.`,
    deterministic_values: {
      current_branch: student?.branch || null,
      current_semester: student?.semester || latest?.semester || null,
      latest_cgpa: cgpa,
      latest_active_backlogs: backlogs,
    },
    thresholds_used: thresholds,
    missing_items: missing,
  };
}

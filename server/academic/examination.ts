/**
 * Examination Rules Module.
 *
 * Summarizes recorded backlog/result statuses and attaches retrieved
 * examination regulation evidence from KLH_Document.pdf without inventing
 * pass marks, internal/external weightages, or supplementary exam rules.
 */

import type {
  AcademicHistoryRecord,
  CalculationResult,
  GradeRecord,
  RetrievedChunk,
} from '../types.ts';

export function evaluateExaminationRules(
  grades: GradeRecord[],
  history: AcademicHistoryRecord[],
  evidenceChunks: RetrievedChunk[]
): CalculationResult {
  const latestHistory = history.length > 0 ? history[history.length - 1] : null;
  const activeBacklogsFromHistory =
    latestHistory && latestHistory.active_backlogs !== '' && Number.isFinite(Number(latestHistory.active_backlogs))
      ? Number(latestHistory.active_backlogs)
      : null;

  const failedRows = grades.filter((g) => /fail|detained|absent|f\b|arrear|backlog/i.test(g.result_status || g.grade));

  const thresholds: CalculationResult['thresholds_used'] = [];
  for (const chunk of evidenceChunks) {
    if (/(exam|examination|supplementary|revaluation|pass|internal|external|semester end|end sem)/i.test(chunk.content)) {
      thresholds.push({
        name: 'Examination regulation excerpt',
        value: 'See excerpt',
        source_page: chunk.page_number,
        source_section: chunk.section_heading,
        evidence_excerpt: chunk.content.slice(0, 260).trim(),
      });
      if (thresholds.length >= 3) break;
    }
  }

  const missing: string[] = [];
  if (grades.length === 0 && history.length === 0) {
    missing.push('Student examination results / academic history records');
  }
  if (thresholds.length === 0) {
    missing.push('Examination regulations from KLH_Document.pdf');
  }

  return {
    module: 'examination',
    status: thresholds.length === 0 ? 'insufficient_evidence' : grades.length === 0 && history.length === 0 ? 'missing_record' : 'calculated',
    summary:
      thresholds.length === 0
        ? 'No examination regulation excerpts were retrieved from KLH_Document.pdf. Please upload and index KLH_Document.pdf before evaluating examination rules.'
        : `Retrieved ${thresholds.length} examination regulation excerpt(s). Student has ${grades.length} recorded grade row(s) and ${history.length} semester history row(s).`,
    deterministic_values: {
      grade_rows_recorded: grades.length,
      flagged_non_pass_rows: failedRows.length,
      latest_active_backlogs: activeBacklogsFromHistory,
      history_semesters_recorded: history.length,
    },
    thresholds_used: thresholds,
    missing_items: missing,
  };
}

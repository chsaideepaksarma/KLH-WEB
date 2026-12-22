/**
 * Minor, Double Major, and Honours Requirements Module.
 *
 * Collects the student's current CGPA, credits earned, and backlog count from
 * academic_history.csv and pairs them ONLY with requirements explicitly found
 * in KLH_Document.pdf. Zero invented CGPA or extra-credit constants.
 */

import type { AcademicHistoryRecord, CalculationResult, RetrievedChunk } from '../types.ts';

export function evaluateHonoursMinor(
  history: AcademicHistoryRecord[],
  evidenceChunks: RetrievedChunk[]
): CalculationResult {
  const latest = history.length > 0 ? history[history.length - 1] : null;
  const cgpa = latest && latest.cgpa !== '' && Number.isFinite(Number(latest.cgpa)) ? Number(latest.cgpa) : null;
  const backlogs =
    latest && latest.active_backlogs !== '' && Number.isFinite(Number(latest.active_backlogs))
      ? Number(latest.active_backlogs)
      : null;
  const creditsEarned =
    latest && latest.credits_earned !== '' && Number.isFinite(Number(latest.credits_earned))
      ? Number(latest.credits_earned)
      : null;

  const thresholds: CalculationResult['thresholds_used'] = [];
  for (const chunk of evidenceChunks) {
    if (/(honours|honors|minor|double major|additional credits|specialization)/i.test(chunk.content)) {
      thresholds.push({
        name: 'Honours / Minor / Double Major rule excerpt',
        value: 'See excerpt',
        source_page: chunk.page_number,
        source_section: chunk.section_heading,
        evidence_excerpt: chunk.content.slice(0, 280).trim(),
      });
      if (thresholds.length >= 4) break;
    }
  }

  const missing: string[] = [];
  if (!latest || cgpa === null) missing.push('Student CGPA in academic_history.csv');
  if (!latest || backlogs === null) missing.push('Active backlog count in academic_history.csv');
  if (thresholds.length === 0) missing.push('Minor / Double Major / Honours rules from KLH_Document.pdf');

  return {
    module: 'honours_minor',
    status: thresholds.length === 0 ? 'insufficient_evidence' : !latest ? 'missing_record' : 'calculated',
    summary:
      thresholds.length === 0
        ? 'No Minor, Double Major, or Honours regulations were retrieved from KLH_Document.pdf.'
        : latest
          ? `Latest recorded academic summary: CGPA ${cgpa ?? 'unavailable'}, credits earned ${creditsEarned ?? 'unavailable'}, active backlogs ${backlogs ?? 'unavailable'}. Compare against the cited document excerpts.`
          : 'Retrieved Minor/Double Major/Honours rules from KLH_Document.pdf, but student academic history records are not yet populated.',
    deterministic_values: {
      latest_semester: latest?.semester || null,
      latest_cgpa: cgpa,
      latest_credits_earned: creditsEarned,
      latest_active_backlogs: backlogs,
    },
    thresholds_used: thresholds,
    missing_items: missing,
  };
}

/**
 * Examination Malpractice Penalties Module.
 *
 * Strictly retrieves documented malpractice categories and penalties from
 * KLH_Document.pdf. Never guesses or fabricates disciplinary punishments.
 */

import type { CalculationResult, RetrievedChunk } from '../types.ts';

export function evaluateMalpractice(evidenceChunks: RetrievedChunk[]): CalculationResult {
  const thresholds: CalculationResult['thresholds_used'] = [];
  for (const chunk of evidenceChunks) {
    if (/(malpractice|unfair means|punishment|penalty|penalties|impersonation|debarred|cancelled)/i.test(chunk.content)) {
      thresholds.push({
        name: 'Malpractice regulation excerpt',
        value: 'See excerpt',
        source_page: chunk.page_number,
        source_section: chunk.section_heading,
        evidence_excerpt: chunk.content.slice(0, 300).trim(),
      });
      if (thresholds.length >= 4) break;
    }
  }

  return {
    module: 'malpractice',
    status: thresholds.length > 0 ? 'calculated' : 'insufficient_evidence',
    summary:
      thresholds.length > 0
        ? `Retrieved ${thresholds.length} malpractice rule excerpt(s) from KLH_Document.pdf. Penalties must follow the exact documented schedule.`
        : 'No malpractice penalty clauses were retrieved from KLH_Document.pdf. Please upload and index the official regulations document.',
    deterministic_values: {
      matched_regulation_excerpts: thresholds.length,
    },
    thresholds_used: thresholds,
    missing_items: thresholds.length > 0 ? [] : ['Malpractice penalty schedule from KLH_Document.pdf'],
  };
}

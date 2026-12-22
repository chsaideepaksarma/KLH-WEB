/**
 * Grading and Grade Points Module.
 *
 * Computes weighted SGPA directly from stored credits and grade_points in
 * grades.csv. It never invents a letter-grade-to-point conversion table; any
 * grade mapping rule must come from KLH_Document.pdf evidence.
 */

import type { CalculationResult, GradeRecord, RetrievedChunk } from '../types.ts';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function evaluateGrading(
  records: GradeRecord[],
  evidenceChunks: RetrievedChunk[]
): CalculationResult {
  if (records.length === 0) {
    return {
      module: 'grading',
      status: 'missing_record',
      summary:
        'No grade records are currently stored for this student ID. Grade-point calculations require legitimate course results in grades.csv.',
      deterministic_values: { courses_recorded: 0 },
      thresholds_used: [],
      missing_items: ['Course-wise grades, credits, and grade points'],
    };
  }

  let totalCredits = 0;
  let weightedPoints = 0;
  let gradedCount = 0;
  const missingGradePoints: string[] = [];

  for (const row of records) {
    const credits = Number(row.credits);
    const points = Number(row.grade_points);
    if (!Number.isFinite(credits) || credits <= 0 || row.grade_points === '' || !Number.isFinite(points)) {
      missingGradePoints.push(row.course_code || row.course_name || 'Unknown Course');
      continue;
    }
    totalCredits += credits;
    weightedPoints += credits * points;
    gradedCount += 1;
  }

  const computedGpa = totalCredits > 0 ? round2(weightedPoints / totalCredits) : null;

  const thresholds: CalculationResult['thresholds_used'] = [];
  for (const chunk of evidenceChunks) {
    if (/(grade point|sgpa|cgpa|letter grade|first class|distinction)/i.test(chunk.content)) {
      thresholds.push({
        name: 'Grading regulation excerpt',
        value: 'See excerpt',
        source_page: chunk.page_number,
        source_section: chunk.section_heading,
        evidence_excerpt: chunk.content.slice(0, 260).trim(),
      });
      if (thresholds.length >= 3) break;
    }
  }

  return {
    module: 'grading',
    status: gradedCount > 0 ? (thresholds.length > 0 ? 'calculated' : 'insufficient_evidence') : 'missing_record',
    summary:
      gradedCount > 0
        ? `Weighted grade-point average computed from ${gradedCount} recorded course(s) is ${computedGpa} (${weightedPoints} grade-point credits / ${totalCredits} credits).`
        : 'Grade records exist, but numeric credits and grade_points are missing so weighted average cannot be computed.',
    deterministic_values: {
      total_records: records.length,
      graded_courses_with_points: gradedCount,
      total_credits_counted: totalCredits,
      weighted_grade_point_sum: round2(weightedPoints),
      computed_weighted_gpa: computedGpa,
    },
    thresholds_used: thresholds,
    missing_items: [
      ...(missingGradePoints.length > 0
        ? [`Missing numeric credits or grade points for: ${missingGradePoints.join(', ')}`]
        : []),
      ...(thresholds.length === 0 ? ['Official grading scale / CGPA rules from KLH_Document.pdf'] : []),
    ],
  };
}

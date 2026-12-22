/**
 * Response Quality, Citation Deduplication, and Advisor-Tone Validation.
 *
 * Implements Section 12 quality guarantees:
 *   1. Deduplicate overlapping chunks and select the smallest sufficient set
 *      of authoritative supporting sources (typically 2–3, up to 4 for multi-part).
 *   2. Reflow PDF-wrapped text into complete grammatical sentences and pick
 *      query-relevant sentences instead of truncated chunk prefixes.
 *   3. Strip leaked internal technical labels (Module:, Status:, missing_record,
 *      Intent detected, Retrieval completed, Source citations (N), model names).
 *   4. Validate inline citations strictly against retrieved pages — never allow
 *      invented page numbers or section headings to reach the user.
 */

import type { QuestionIntent } from '../academic/index.ts';
import type { CalculationResult, RetrievedChunk } from '../types.ts';

export interface SelectedSource {
  chunk_id: string;
  page_number: number;
  printed_page: number | null;
  section_heading: string;
  has_table: boolean;
  score: number;
  excerpt: string;
  citation_tag: string;
}

export interface QualityCheckResult {
  cleanedAnswer: string;
  issues: string[];
  needsRetry: boolean;
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for',
  'from', 'how', 'i', 'if', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or',
  'the', 'this', 'to', 'what', 'when', 'where', 'which', 'who', 'will', 'with',
  'about', 'am', 'get', 'have', 'should', 'tell', 'there', 'would', 'you', 'your',
  'must', 'need', 'needed', 'any', 'into', 'also', 'than',
]);

const SPELLING_MAP: Record<string, string> = {
  unauthorised: 'unauthorized',
  authorised: 'authorized',
  honours: 'honors',
  counselling: 'counseling',
  cancelled: 'canceled',
  programme: 'program',
  penalised: 'penalized',
};

function queryTokensOf(text: string): string[] {
  return Array.from(
    new Set(
      (text.toLowerCase().match(/[a-z0-9]+(?:[.%][0-9]+)?%?/g) || [])
        .map((t) => SPELLING_MAP[t] || t)
        .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
    )
  );
}

export function formatCitationTag(
  sectionHeading: string,
  printedPage: number | null | undefined,
  pdfPage: number
): string {
  const cleanSection = sectionHeading.replace(/\s+/g, ' ').trim();
  if (printedPage != null) {
    return `[${cleanSection}, Printed Page ${printedPage}, PDF Page ${pdfPage}]`;
  }
  return `[${cleanSection}, PDF Page ${pdfPage}]`;
}

/**
 * Selects the smallest sufficient, deduplicated set of authoritative sources
 * from retrieved chunks so students see 2–3 focused references rather than 8.
 */
export function selectSufficientSources(
  retrieved: RetrievedChunk[],
  question: string,
  intent: QuestionIntent
): SelectedSource[] {
  if (retrieved.length === 0) return [];

  // Reject weak out-of-scope keyword hits (e.g., matching only "hostel"/"time" on Wi-Fi/curfew, or only "fee" on mess/bus).
  const qTokens = queryTokensOf(question);
  const top = retrieved[0];
  const topCoverage = qTokens.length > 0 ? top.matched_terms.length / qTokens.length : 0;
  if (
    (qTokens.length >= 3 && top.matched_terms.length <= 1 && top.bm25_score < 9) ||
    (qTokens.length >= 4 && top.matched_terms.length <= 2 && top.bm25_score < 7.8) ||
    (qTokens.length >= 5 && topCoverage < 0.28 && top.vector_score < 0.2)
  ) {
    return [];
  }

  const isMultiPart =
    intent.queryStyle === 'multi_part' ||
    /\b(difference between|compare|versus|vs|both|and for|and in the|and how does)\b/i.test(question);

  const maxSources = isMultiPart ? 4 : 3;
  const topScore = top.combined_score || 0;
  const topSectionKey = top.section_heading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const minRelativeScore = isMultiPart ? topScore * 0.62 : topScore * 0.72;

  // Prefer continuation pages of the exact same authoritative section (e.g. Malpractice pp.21-22).
  const ordered = [...retrieved].sort((a, b) => {
    const aSame = a.section_heading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === topSectionKey ? 1 : 0;
    const bSame = b.section_heading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === topSectionKey ? 1 : 0;
    if (aSame !== bSame && Math.abs(a.combined_score - b.combined_score) < topScore * 0.35) {
      return bSame - aSame;
    }
    return b.combined_score - a.combined_score;
  });

  const dedupedMap = new Map<string, SelectedSource>();

  for (const chunk of ordered) {
    const sectionKey = chunk.section_heading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const key = `${sectionKey}::${chunk.page_number}`;
    const existing = dedupedMap.get(key);

    if (existing) {
      const trimmedNew = chunk.content.trim();
      if (
        trimmedNew.length > 0 &&
        !existing.excerpt.includes(trimmedNew.slice(0, 80)) &&
        existing.excerpt.length < 2200
      ) {
        existing.excerpt = `${existing.excerpt}\n\n${trimmedNew}`;
      }
      existing.has_table = existing.has_table || chunk.has_table;
      existing.score = Math.max(existing.score, chunk.combined_score);
      continue;
    }

    if (dedupedMap.size >= maxSources) continue;
    const isSameTopSection = sectionKey === topSectionKey;
    if (dedupedMap.size >= 1 && !isSameTopSection && chunk.combined_score < minRelativeScore) continue;

    // Avoid adding lower-scoring generic FAQ duplicates when a primary section already covers the topic.
    if (
      dedupedMap.size >= 2 &&
      sectionKey === 'faqs' &&
      chunk.combined_score < topScore * 0.85
    ) {
      continue;
    }

    dedupedMap.set(key, {
      chunk_id: chunk.chunk_id,
      page_number: chunk.page_number,
      printed_page: chunk.printed_page ?? null,
      section_heading: chunk.section_heading.replace(/\s+/g, ' ').trim(),
      has_table: chunk.has_table,
      score: chunk.combined_score,
      excerpt: chunk.content.trim(),
      citation_tag: formatCitationTag(chunk.section_heading, chunk.printed_page, chunk.page_number),
    });
  }

  return Array.from(dedupedMap.values());
}

/**
 * Strips internal technical labels and robotic closing filler, and validates
 * every inline citation against the actually retrieved sources.
 */
export function sanitizeAndValidateResponse(
  rawAnswer: string,
  sources: SelectedSource[],
  question: string,
  needsStudentData: boolean,
  hasStudentData: boolean
): QualityCheckResult {
  const issues: string[] = [];
  let text = rawAnswer.replace(/\r\n/g, '\n').trim();

  const leakedMetaPatterns = [
    /^\s*(module|status|intent detected|retrieval completed|source citations|model)\s*:\s*.*$/gim,
    /\b(missing_record|insufficient_evidence|not_applicable|openai\/gpt-oss-\w+|llama-3\.\d+-\w+)\b/gi,
    /^\s*Retrieved\s+\d+\s+relevant\s+regulation\s+passage\(s\).*$/gim,
  ];

  for (const pat of leakedMetaPatterns) {
    if (pat.test(text)) {
      issues.push('Contains internal technical metadata that should not be shown to students.');
      pat.lastIndex = 0;
      text = text.replace(pat, '');
    }
  }

  // Strip robotic closing fluff.
  text = text
    .replace(
      /\n*\s*(I hope this helps!?|Hope this helps!?|Feel free to ask[^.\n]*\.?|Let me know if you (?:have|need) any (?:other|further) questions[^.\n]*\.?)\s*$/i,
      ''
    )
    .trim();

  // Remove accidental leading repetition of the user's question.
  const qNorm = question.trim().replace(/[?.!]+$/, '').toLowerCase();
  const lines = text.split('\n');
  if (lines.length > 1) {
    const firstNorm = lines[0]
      .replace(/^(question|you asked)\s*:\s*/i, '')
      .replace(/[*_#]+/g, '')
      .trim()
      .replace(/[?.!]+$/, '')
      .toLowerCase();
    if (firstNorm && firstNorm === qNorm) {
      lines.shift();
      text = lines.join('\n').trim();
    }
  }

  // Validate inline bracket citations against retrieved sources ONLY.
  const allowedPdfPages = new Set(sources.map((s) => s.page_number));
  const allowedPrintedPages = new Set(
    sources.map((s) => s.printed_page).filter((p): p is number => p != null)
  );

  text = text.replace(/\[([^\[\]]{6,160})\]/g, (fullMatch, inner: string) => {
    const looksLikeCitation = /\b(printed\s+page|pdf\s+page|page|p\.)\s*\d+/i.test(inner);
    if (!looksLikeCitation) return fullMatch;

    const pdfMatch = inner.match(/pdf\s*(?:page|p\.?)\s*(\d+)/i);
    const printedMatch = inner.match(/printed\s*(?:page|p\.?)\s*(\d+)/i);
    const genericMatch = !pdfMatch && !printedMatch ? inner.match(/(?:page|p\.?)\s*(\d+)/i) : null;

    if (pdfMatch && !allowedPdfPages.has(Number(pdfMatch[1]))) {
      issues.push(`Removed unverified citation referencing PDF Page ${pdfMatch[1]}.`);
      return '';
    }
    if (printedMatch && !allowedPrintedPages.has(Number(printedMatch[1]))) {
      issues.push(`Removed unverified citation referencing Printed Page ${printedMatch[1]}.`);
      return '';
    }
    if (genericMatch) {
      const n = Number(genericMatch[1]);
      if (!allowedPdfPages.has(n) && !allowedPrintedPages.has(n)) {
        issues.push(`Removed unverified citation referencing Page ${n}.`);
        return '';
      }
    }

    return fullMatch.replace(/\s+/g, ' ');
  });

  if (needsStudentData && !hasStudentData) {
    if (
      /\b(your attendance is 0|you have 0%|you failed|not eligible because no record|ineligible due to missing)\b/i.test(
        text
      )
    ) {
      issues.push('Incorrectly treated missing student record as zero, failure, or ineligibility.');
    }
  }

  text = text.replace(/[ \t]+\./g, '.').replace(/\n{3,}/g, '\n\n').trim();

  if (/\{\s*"[a-z_]+"\s*:\s*/i.test(text)) {
    issues.push('Response appears to include raw JSON output.');
  }

  if (sources.length > 0 && text.length < 30) {
    issues.push('Response is too short to adequately answer the question.');
  }

  if (sources.length > 0 && !/\[[^\[\]]*(?:page|p\.)\s*\d+[^\[\]]*\]/i.test(text)) {
    issues.push(
      'Include inline citations using the exact provided [Section, Printed Page X, PDF Page Y] tags.'
    );
  }

  return {
    cleanedAnswer: text,
    issues,
    needsRetry: issues.some(
      (i) =>
        i.includes('raw JSON') ||
        i.includes('internal technical metadata') ||
        i.includes('treated missing student record') ||
        i.includes('too short') ||
        i.includes('unverified citation')
    ),
  };
}

/**
 * Reflows raw PDF-extracted lines into clean, complete prose statements:
 *   - Removes running headers/footers.
 *   - Joins hyphenated line breaks and mid-sentence wraps.
 *   - Keeps bullet points, numbered clauses, and table rows separate.
 */
function reflowPdfUnits(content: string, sectionHeading: string): string[] {
  const cleanedRaw = content
    .replace(/\r\n/g, '\n')
    .replace(/Y25:\s*B\.Tech\.[^\n]*/gi, '')
    .replace(/Koneru Lakshmaiah Education Foundation[^\n]*/gi, '')
    .trim();

  const rawLines = cleanedRaw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const units: string[] = [];
  let current = '';

  const isUnitStart = (line: string) =>
    /^(?:[-*•▪◦●]|Clause\s+\d+\s*:|Penalty\s*:|Q\s*:|A\s*:|\([a-z0-9]+\)|[A-Z][A-Za-z\s/-]{2,34}:\s)/.test(
      line
    ) || line.includes(' | ');

  const flush = () => {
    const u = current
      .replace(/^[-*•▪◦●]\s*/, '')
      .replace(/\s+\|\s+/g, ': ')
      .replace(/:\s*:\s*/g, ': ')
      .replace(/\s+/g, ' ')
      .trim();
    if (u.length >= 22) {
      units.push(u);
    }
    current = '';
  };

  for (const line of rawLines) {
    if (isUnitStart(line)) {
      if (current) flush();
      current = line;
    } else if (!current) {
      current = line;
    } else if (current.endsWith('-')) {
      // Join hyphenated word break or trailing hyphen like "semester-\nend exam".
      current = `${current}${line}`;
    } else {
      current = `${current} ${line}`;
    }
  }
  if (current) flush();

  const normHeading = sectionHeading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const escapedHeading = sectionHeading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const leadingHeadingRe = new RegExp(`^${escapedHeading}\\s*[:\\-–—]?\\s*`, 'i');
  const deduped: string[] = [];

  for (const unit of units) {
    const stripped = unit.replace(leadingHeadingRe, '').trim() || unit;
    const normUnit = stripped.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (normUnit === normHeading || normUnit.length < 18) continue;
    // Skip trailing colon-only intro stubs that didn't carry a rule.
    if (stripped.endsWith(':') && stripped.length < 95 && !stripped.includes('—')) continue;
    const key = normUnit.slice(0, 70);
    if (!deduped.some((d) => d.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70) === key)) {
      deduped.push(stripped);
    }
  }

  // Merge paired "Clause N: ..." + "Penalty: ..." lines so malpractice rules stay together!
  const merged: string[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const curr = deduped[i];
    const next = deduped[i + 1];
    if (/^Clause\s+\d+\s*:/i.test(curr) && next && /^Penalty\s*:/i.test(next)) {
      merged.push(`${curr.replace(/[.:]+$/, '')}. ${next}`);
      i += 1;
    } else {
      merged.push(curr);
    }
  }

  return merged;
}

/**
 * Picks the most query-relevant complete statements from a source passage.
 */
function pickRelevantUnits(
  content: string,
  sectionHeading: string,
  question: string,
  maxUnits = 3
): string[] {
  const qTokens = queryTokensOf(question);
  const units = reflowPdfUnits(content, sectionHeading);
  if (units.length === 0) return [];

  const scored = units.map((text, idx) => {
    const lower = text.toLowerCase().replace(/unauthorised/g, 'unauthorized').replace(/honours/g, 'honors');
    let score = 0;
    for (const tok of qTokens) {
      if (lower.includes(tok)) {
        score += 3;
      }
    }
    if (/\b\d+(?:\.\d+)?%|\b\d+\s*(?:credits?|semesters?|years?|weeks?|rs\.)/i.test(text)) {
      score += 1.5;
    }
    if (/\b(minimum|maximum|penalty|eligible|required|condonation|detained)\b/i.test(text)) {
      score += 1;
    }
    score += Math.max(0, 0.4 - idx * 0.03);
    return { text, score, idx };
  });

  scored.sort((a, b) => b.score - a.score);
  const chosen = scored.slice(0, maxUnits).sort((a, b) => a.idx - b.idx);
  return chosen.map((c) => {
    const s = c.text.replace(/\s+\./g, '.').replace(/:\./g, ':').trim();
    return /[.!?:]$/.test(s) ? s : `${s}.`;
  });
}

/**
 * Produces a natural, complete-sentence academic advisor response strictly
 * from verified sources when no Groq API key is configured or synthesis fails.
 * Zero raw chunk truncation, zero internal metadata labels.
 */
export function buildNaturalFallbackAnswer(options: {
  question: string;
  intent: QuestionIntent;
  calculation: CalculationResult;
  sources: SelectedSource[];
  docName: string;
  hasStudentData: boolean;
  isGuest: boolean;
  llmError: string | null;
}): string {
  const { question, intent, calculation, sources, docName, hasStudentData, isGuest, llmError } =
    options;

  if (sources.length === 0) {
    if (intent.needsStudentData && hasStudentData && calculation.summary) {
      return calculation.summary;
    }
    return `I couldn't find information covering this question in ${docName}. Because I only rely on the official university regulations document, I can't state a rule or threshold for this topic. Please consult the Office of Dean Academics or your faculty advisor for clarification.`;
  }

  const paragraphs: string[] = [];

  // Natural handling when personal records are needed but unavailable.
  if (intent.needsStudentData && !hasStudentData) {
    if (isGuest) {
      paragraphs.push(
        `I can explain the relevant university regulation below, though I can't check your personal academic standing unless you sign in to your portal account.`
      );
    } else if (intent.module === 'attendance') {
      paragraphs.push(
        `I can explain the university's attendance requirement below, but I couldn't find an attendance record for your account yet. Please check with your faculty or academic office to verify your attendance—missing data is never treated as zero or ineligibility.`
      );
    } else if (intent.module === 'grading') {
      paragraphs.push(
        `I can share the university's grading policy below, though no grade records have been published for your account yet. Once recorded, I can review your individual standing.`
      );
    } else if (intent.module === 'registration') {
      paragraphs.push(
        `I can share the registration and credit-limit rules below, though no course enrollment records are currently available for your account.`
      );
    } else {
      paragraphs.push(
        `I can explain the relevant regulation below, though the personal academic record needed to confirm your individual eligibility isn't available yet. Please check with your faculty advisor or the academic office.`
      );
    }
  } else if (intent.needsStudentData && hasStudentData && calculation.summary) {
    paragraphs.push(calculation.summary);
  }

  // Pick the best-matching complete statements from the minimal sufficient sources.
  const limit = intent.queryStyle === 'multi_part' ? Math.min(3, sources.length) : Math.min(2, sources.length);
  const usedSentences = new Set<string>();

  for (let i = 0; i < limit; i++) {
    const src = sources[i];
    const perSource = i === 0 ? 3 : 2;
    const picked = pickRelevantUnits(src.excerpt, src.section_heading, question, perSource).filter(
      (s) => {
        const key = s.toLowerCase().slice(0, 65);
        if (usedSentences.has(key)) return false;
        usedSentences.add(key);
        return true;
      }
    );
    if (picked.length === 0) continue;

    if (picked.length === 1) {
      paragraphs.push(
        `According to **${src.section_heading}**, ${picked[0].charAt(0).toLowerCase()}${picked[0].slice(1)} ${src.citation_tag}`
      );
    } else {
      const lead =
        i === 0
          ? `According to **${src.section_heading}**:`
          : `Under **${src.section_heading}**:`;
      paragraphs.push(`${lead}\n\n${picked.map((s) => `- ${s}`).join('\n')}\n\n${src.citation_tag}`);
    }
  }

  if (llmError) {
    paragraphs.push(
      `Note: Full conversational summary generation wasn't available right now (${llmError}), so the exact relevant clauses from the regulations are shown above.`
    );
  }

  return paragraphs.join('\n\n');
}

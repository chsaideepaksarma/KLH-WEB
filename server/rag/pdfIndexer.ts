/**
 * PDF Document Indexer for KLH_Document.pdf.
 *
 * Uses pdfjs-dist (pure JS, no native dependencies required) to extract text
 * page by page, reconstructing row-aligned text so tabular academic rules
 * (grading scales, malpractice schedules, credit limits) remain intact.
 * Preserves exact page numbers and detected section headings in every chunk.
 */

import fs from 'node:fs';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  PDF_UPLOAD_PATH,
  loadDocumentIndex,
  saveDocumentIndex,
} from '../storage/csvRepository.ts';
import type { DocumentChunk, DocumentIndex } from '../types.ts';

// Path to the official KLH regulations PDF attached to the workspace.
export const BUNDLED_KLH_PDF_PATH = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'Problem_1_KLH_Document_5de2bb56.pdf'
);
export const BUNDLED_KLH_PDF_URL = '/assets/aistudio/Problem_1_KLH_Document_5de2bb56.pdf';

interface TextLine {
  y: number;
  items: Array<{ x: number; text: string }>;
}

/**
 * Known noise lines repeated on every page header/footer in KLH_Document.pdf.
 */
function isHeaderOrFooterLine(line: string): boolean {
  if (/^Koneru Lakshmaiah Education Foundation/i.test(line)) return true;
  if (/^Y25:\s*B\.Tech\.\s*-\s*Artificial Intelligence and Data Science/i.test(line)) return true;
  return false;
}

/**
 * Extracts the printed page number from the top header line if present.
 * Example: "Y25: B.Tech. - Artificial Intelligence and Data Science   12" -> 12
 */
function extractPrintedPage(lines: string[]): number | null {
  for (const line of lines.slice(0, 3)) {
    if (/Y25:\s*B\.Tech/i.test(line)) {
      const m = line.match(/(\d{1,3})\s*$/);
      if (m) return Number(m[1]);
    }
    if (/^\d{1,3}$/.test(line.trim())) {
      return Number(line.trim());
    }
  }
  return null;
}

/**
 * Reconstructs readable lines on a PDF page by grouping text runs with similar
 * vertical (Y) coordinates and sorting left-to-right by X coordinate.
 * Multi-column gaps are separated with " | " to preserve table structure.
 */
function reconstructPageLines(rawItems: Array<Record<string, unknown>>): {
  lines: string[];
  hasTableLikeRows: boolean;
} {
  const grouped: TextLine[] = [];

  for (const item of rawItems) {
    const str = typeof item.str === 'string' ? item.str.trim() : '';
    const transform = Array.isArray(item.transform) ? (item.transform as number[]) : null;
    if (!str || !transform || transform.length < 6) continue;

    const x = transform[4];
    const y = transform[5];

    // Group items within ~3.5 PDF units vertically onto the same row.
    let line = grouped.find((l) => Math.abs(l.y - y) <= 3.5);
    if (!line) {
      line = { y, items: [] };
      grouped.push(line);
    }
    line.items.push({ x, text: str });
  }

  // PDF Y coordinates run bottom-to-top, so sort descending for reading order.
  grouped.sort((a, b) => b.y - a.y);

  let tableRowCount = 0;
  const lines: string[] = [];

  for (const row of grouped) {
    row.items.sort((a, b) => a.x - b.x);
    let combined = '';
    let gaps = 0;

    for (let i = 0; i < row.items.length; i++) {
      const current = row.items[i];
      if (i > 0) {
        const prev = row.items[i - 1];
        const horizontalGap = current.x - prev.x;
        // Larger horizontal gap suggests adjacent table columns.
        if (horizontalGap > 55) {
          combined += ' | ';
          gaps += 1;
        } else {
          combined += ' ';
        }
      }
      combined += current.text;
    }

    const cleaned = combined.replace(/\s+/g, ' ').trim();
    if (cleaned) {
      if (gaps >= 2) tableRowCount += 1;
      lines.push(cleaned);
    }
  }

  return { lines, hasTableLikeRows: tableRowCount >= 2 };
}

/**
 * Detects natural academic regulation section headings from KLH_Document.pdf.
 * Avoids mistaking bullet items, table rows, or full sentences for headings.
 */
function looksLikeHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 4 || trimmed.length > 78) return false;
  if (trimmed.includes('|')) return false;
  if (/^[•\-*]/.test(trimmed)) return false;
  if (/[.;]$/.test(trimmed)) return false;
  if (/^(Q:|A:|\(?\w\)\s)/i.test(trimmed)) return false;
  if (/^Note:/i.test(trimmed)) return false;
  if (/^Clause\s+\d+:/i.test(trimmed)) return false;
  if (isHeaderOrFooterLine(trimmed)) return false;

  // Numbered headings like "4.2 Attendance Requirements"
  if (/^(?:section|chapter|clause|annexure|appendix)?\s*\d+(?:\.\d+){0,3}[\s.:–-]+[A-Za-z]/i.test(trimmed)) {
    return true;
  }

  // Short title-case / capitalized regulation headings (no trailing period, <= 9 words)
  const words = trimmed.split(/\s+/);
  if (words.length <= 9 && !trimmed.includes(':') && /^[A-Z][A-Za-z0-9&(),/\- ]+$/.test(trimmed)) {
    // Require explicit well-known academic heading cues OR all words capitalized / short phrase
    const knownHeading =
      /^(PEOs|PO\s*&\s*PSO|Program Educational Objectives|Program Outcomes|Program Rules|Admission Eligibility|Program Structure|Academic Flexibilities|Major Flexibilities|Program Add-ons|Registration Process|Summer Term Registration|Course Categories|Requirements for the award of Degree|Multiple Entry and Exit|Branch Transfer|Academic Bank of Credits|Award of Class|Award of Medals|Course Flexibilities|Attendance calculation|Attendance requirements|Attendance-based marks|Attendance waiver|Compensatory|Course-based promotion|Eligibility for appearing|Assessment & Evaluation|Semester-In Evaluation|Semester-End Evaluation|Absence in Assessment|Remedial Classes Policy|Assessment of Project|Grading Process|Course handout|Betterment|Supplementary|Revaluation|Credit Transfer|Semester Promotion policy|Counselling procedure|Mentor-Mentee allocation|Academic Counselling Board|Rustication policy|Malpractice penalty policy|Plagiarism Penalty Policy|Terminology|FAQs)/i.test(
        trimmed
      );
    if (knownHeading) return true;
    const capWords = words.filter((w) => /^[A-Z]/.test(w) || /^(of|and|in|for|the|to|a|on|&|-|with)$/i.test(w));
    if (words.length >= 2 && capWords.length === words.length && trimmed.length <= 58) {
      return true;
    }
  }

  return false;
}

/**
 * Splits a page's lines into overlapping chunks (~950 chars) while tracking
 * the active section heading, PDF page number, and printed header page number.
 */
function chunkPage(
  pageNumber: number,
  printedPage: number | null,
  lines: string[],
  hasTable: boolean,
  activeHeading: string
): { chunks: DocumentChunk[]; lastHeading: string } {
  const chunks: DocumentChunk[] = [];
  let heading = activeHeading;
  let buffer: string[] = [];
  let bufferChars = 0;
  let partIdx = 1;

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (text.length < 25) return;
    chunks.push({
      chunk_id: `P${pageNumber}-C${partIdx++}`,
      page_number: pageNumber,
      printed_page: printedPage,
      section_heading: heading || `Page ${printedPage ?? pageNumber}`,
      content: text,
      has_table: hasTable || text.includes(' | '),
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || isHeaderOrFooterLine(line) || /^\d{1,3}$/.test(line)) {
      continue;
    }

    if (looksLikeHeading(line)) {
      if (bufferChars >= 140) {
        flush();
        buffer = [];
        bufferChars = 0;
      }
      heading = line;
    }

    buffer.push(line);
    bufferChars += line.length + 1;

    if (bufferChars >= 950) {
      flush();
      const overlap = buffer.slice(-2);
      buffer = overlap;
      bufferChars = overlap.reduce((acc, s) => acc + s.length + 1, 0);
    }
  }

  flush();
  return { chunks, lastHeading: heading };
}

/**
 * Validates that a buffer starts with the standard PDF magic bytes (%PDF-).
 */
export function isValidPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

/**
 * Extracts text and tables from a PDF buffer, saves the PDF safely inside
 * data/uploads/, and persists document_index.json.
 */
export async function indexUploadedPdf(
  pdfBuffer: Buffer,
  originalFilename: string,
  uploadedBy: string,
  publicPdfUrl: string | null = null
): Promise<DocumentIndex> {
  if (!isValidPdfBuffer(pdfBuffer)) {
    throw new Error('Uploaded file is not a valid PDF document.');
  }

  fs.mkdirSync(path.dirname(PDF_UPLOAD_PATH), { recursive: true });
  fs.writeFileSync(PDF_UPLOAD_PATH, pdfBuffer);

  const uint8 = new Uint8Array(pdfBuffer);
  const loadingTask = getDocument({
    data: uint8,
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;

  const allChunks: DocumentChunk[] = [];
  let activeHeading = 'Program Educational Objectives (PEOs)';

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const { lines, hasTableLikeRows } = reconstructPageLines(
      textContent.items as Array<Record<string, unknown>>
    );
    const printedPage = extractPrintedPage(lines);
    const { chunks, lastHeading } = chunkPage(
      pageNum,
      printedPage,
      lines,
      hasTableLikeRows,
      activeHeading
    );
    activeHeading = lastHeading;
    allChunks.push(...chunks);
  }

  if (allChunks.length === 0) {
    throw new Error(
      'No extractable text was found in the PDF. If it is a scanned image PDF, run OCR before uploading.'
    );
  }

  const safeDisplayName =
    originalFilename
      .replace(/[^a-zA-Z0-9._ -]/g, '')
      .trim()
      .slice(0, 120) || 'KLH_Document.pdf';

  const index: DocumentIndex = {
    meta: {
      filename: safeDisplayName,
      public_pdf_url: publicPdfUrl,
      uploaded_at: new Date().toISOString(),
      uploaded_by: uploadedBy,
      page_count: pageCount,
      chunk_count: allChunks.length,
      table_chunk_count: allChunks.filter((c) => c.has_table).length,
    },
    chunks: allChunks,
  };

  saveDocumentIndex(index);
  return index;
}

/**
 * Automatically indexes the bundled KLH_Document.pdf on server startup if no
 * document index exists yet. Never overwrites a custom index uploaded by Admin.
 */
export async function ensureBundledDocumentIndexed(): Promise<DocumentIndex | null> {
  const existing = loadDocumentIndex();
  if (existing) {
    return existing;
  }
  if (!fs.existsSync(BUNDLED_KLH_PDF_PATH)) {
    return null;
  }
  const buffer = fs.readFileSync(BUNDLED_KLH_PDF_PATH);
  return indexUploadedPdf(
    buffer,
    'KLH_Document.pdf',
    'system-initial-index',
    BUNDLED_KLH_PDF_URL
  );
}

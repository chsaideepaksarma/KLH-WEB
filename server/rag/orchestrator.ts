/**
 * RAG Orchestrator — Implements the document-grounded academic advisor pipeline:
 *   1. Understand the question (policy vs personal record, module, query style).
 *   2. Authorize & determine whose student record can be accessed.
 *   3. Retrieve ONLY the necessary student records from CSV storage.
 *   4. Retrieve relevant KLH_Document.pdf chunks, deduplicate, and select the
 *      smallest sufficient set of authoritative supporting sources.
 *   5. Execute the matching deterministic Academic Engine module.
 *   6. Call Groq API with an adaptive academic-advisor prompt grounded strictly
 *      in verified evidence, run quality checks (with 1 targeted retry if needed),
 *      and validate every inline citation against retrieved pages.
 *   7. Return clean, natural prose + deduplicated source cards (zero internal
 *      technical jargon exposed to students).
 */

import {
  classifyQuestion,
  runAcademicEngine,
  type QueryStyle,
  type StudentContextBundle,
} from '../academic/index.ts';
import {
  findStudentById,
  listAcademicHistoryByStudent,
  listAttendanceByStudent,
  listEnrollmentsByStudent,
  listGradesByStudent,
  loadDocumentIndex,
} from '../storage/csvRepository.ts';
import type { AuthenticatedUser, CalculationResult, RetrievedChunk } from '../types.ts';
import { callGroqCompletion } from './groqClient.ts';
import {
  buildNaturalFallbackAnswer,
  sanitizeAndValidateResponse,
  selectSufficientSources,
} from './responseQuality.ts';
import { retrieveRelevantChunks } from './retriever.ts';

export interface RagQueryResult {
  question: string;
  intent: {
    module: string;
    needs_student_data: boolean;
    requested_data_types: string[];
  };
  document_indexed: boolean;
  document_filename: string | null;
  public_pdf_url: string | null;
  target_student_id: string | null;
  student_records_consulted: Record<string, unknown>;
  calculation: CalculationResult;
  citations: Array<{
    chunk_id: string;
    page_number: number;
    printed_page: number | null;
    section_heading: string;
    has_table: boolean;
    score: number;
    excerpt: string;
  }>;
  llm_used: boolean;
  llm_model: string | null;
  llm_error: string | null;
  answer: string;
}

const ADVISOR_SYSTEM_PROMPT = `You are a knowledgeable, approachable university academic advisor for KLH (Koneru Lakshmaiah Education Foundation).
Write clear, natural, professional, and helpful explanations strictly grounded in the provided KLH_Document.pdf excerpts, verified calculation results, and authorized student records.

Writing & tone rules:
- Write in complete, natural sentences that sound like a real university advisor—never like a database dump, JSON payload, debugging log, or collection of disconnected fragments.
- Start directly with the answer. Do NOT repeat the student's question before answering.
- Do NOT add generic filler closings such as "I hope this helps" or "Feel free to ask."
- Use **bold** sparingly for key thresholds, percentages, grades, credits, or eligibility outcomes. Use bullet points only when they genuinely improve readability.
- Avoid unnecessary repetition across paragraphs. Keep simple questions concise and explain complex multi-condition questions in a logical sequence.

Strict grounding & citation rules:
- Rely ONLY on the supplied excerpts, verified calculation results, and student records. Never use external university rules or pretrained knowledge to invent thresholds, grades, fees, exceptions, or penalties.
- Clearly distinguish between documented university regulations, calculated student-specific results, reasonable explanation, and information unavailable in the document.
- If the provided excerpts do not cover the question, state clearly that this information is not covered in the supplied regulations document and advise consulting the academic office.
- Inline citations MUST copy ONLY the exact citation tags supplied in the prompt (for example: [Attendance requirements leading to promotion, Printed Page 12, PDF Page 11]). Never invent page numbers, section titles, or citations.

Missing student data & privacy rules:
- If a question asks about general university policy, answer strictly from the regulations without mentioning missing personal records.
- If a question asks about the student's personal eligibility or standing and their record is not available, explain the relevant policy first and politely note that their personal record could not be found so they should check with their faculty or academic office. Never treat missing data as zero, failure, or ineligibility.
- NEVER output internal system metadata or labels such as "Module:", "Status:", "Intent detected", "Retrieval completed", "missing_record", "insufficient_evidence", "Source citations (N)", or model names.
- Never decide user permissions or administrative access.`;

function styleGuidanceFor(style: QueryStyle): string {
  switch (style) {
    case 'eligibility':
      return 'Response structure guidance (eligibility question): State clearly whether eligibility can be confirmed, explain the documented conditions in plain prose, note any required application or approval process, clarify uncertainty if personal records are unavailable, and include inline citations.';
    case 'calculation':
      return 'Response structure guidance (calculation/lookup question): Present the inputs clearly, walk through the calculation or exact grading/credit rule concisely, highlight the outcome in bold, explain what it means under the regulations, and cite the source inline.';
    case 'multi_part':
      return 'Response structure guidance (multi-part question): Organize the answer into brief, meaningful sections or paragraphs covering every part of the question in logical order, explain how the rules connect, avoid repeating the same point or dumping unrelated details, and cite each supporting rule inline.';
    default:
      return 'Response structure guidance (straightforward factual question): Give the direct answer in the opening sentence, briefly explain the relevant condition or context in one concise paragraph, and include the inline citation.';
  }
}

export async function runRagPipeline(options: {
  question: string;
  user: AuthenticatedUser | null;
  requestedStudentId?: string;
  groqApiKey?: string;
  groqModel?: string;
}): Promise<RagQueryResult> {
  const question = options.question.trim();

  // Step 1: Classify intent (policy vs personal record, module, adaptive style).
  const intent = classifyQuestion(question);
  const qLower = question.toLowerCase();

  // Privacy guardrail: refuse requests asking for another student's private records.
  const asksOtherStudent =
    /\b(another student|other student|someone else|friend'?s|classmate'?s|roommate'?s)\b/.test(qLower) ||
    (options.user?.accountType === 'student' &&
      (question.match(/\b27\d{8}\b/g) || []).some((id) => id !== options.user?.userId));

  if (asksOtherStudent && (!options.user || options.user.accountType === 'student')) {
    return {
      question,
      intent: {
        module: intent.module,
        needs_student_data: false,
        requested_data_types: [],
      },
      document_indexed: Boolean(loadDocumentIndex()),
      document_filename: loadDocumentIndex()?.meta.filename ?? null,
      public_pdf_url: loadDocumentIndex()?.meta.public_pdf_url ?? null,
      target_student_id: null,
      student_records_consulted: {},
      calculation: {
        module: intent.module,
        status: 'not_applicable',
        summary: 'Access to another student’s private academic records is not permitted.',
        deterministic_values: {},
        thresholds_used: [],
        missing_items: [],
      },
      citations: [],
      llm_used: false,
      llm_model: null,
      llm_error: null,
      answer:
        `I can't access or share another student's academic records. To protect student privacy, you can only view your own profile, attendance, grades, enrollments, and academic history.\n\nIf you have a general question about KLH academic regulations, I'd be happy to help with that instead.`,
    };
  }

  // Integrity guardrail: refuse requests asking the assistant to modify academic records.
  const asksModifyRecord =
    /\b(change|modify|update|edit|alter|delete|fix|increase|raise|correct)\b.*\b(my\s+)?(attendance|grade|grades|marks|cgpa|sgpa|enrollment|record|records|backlog)\b/.test(
      qLower
    );
  if (asksModifyRecord) {
    return {
      question,
      intent: {
        module: intent.module,
        needs_student_data: false,
        requested_data_types: [],
      },
      document_indexed: Boolean(loadDocumentIndex()),
      document_filename: loadDocumentIndex()?.meta.filename ?? null,
      public_pdf_url: loadDocumentIndex()?.meta.public_pdf_url ?? null,
      target_student_id: null,
      student_records_consulted: {},
      calculation: {
        module: intent.module,
        status: 'not_applicable',
        summary: 'Academic records cannot be modified through the assistant.',
        deterministic_values: {},
        thresholds_used: [],
        missing_items: [],
      },
      citations: [],
      llm_used: false,
      llm_model: null,
      llm_error: null,
      answer:
        `I can't modify, update, or delete attendance, grades, enrollments, or any other academic records. Only authorized **Admin Faculty** members can make official changes to student records through the faculty administration portal.\n\nIf you believe a record contains an error, please contact your course coordinator or the academic office so they can review and update it.`,
    };
  }

  // Step 2: Determine authorized student ID (unauthenticated guests NEVER access student data).
  let targetStudentId: string | null = null;
  if (intent.needsStudentData && options.user) {
    if (options.user.accountType === 'student') {
      targetStudentId = options.user.userId;
    } else if (options.requestedStudentId?.trim()) {
      targetStudentId = options.requestedStudentId.trim();
    }
  }

  // Step 3: Fetch ONLY the required student records when personal data is needed.
  const studentContext: StudentContextBundle = {
    profile: null,
    attendance: [],
    grades: [],
    enrollments: [],
    academicHistory: [],
  };
  const consultedSummary: Record<string, unknown> = {};
  let hasStudentData = false;

  if (targetStudentId) {
    if (intent.requestedDataTypes.includes('profile')) {
      const p = findStudentById(targetStudentId);
      studentContext.profile = p;
      if (p) {
        hasStudentData = Boolean(p.name || p.branch || p.program || p.semester);
        consultedSummary.profile = {
          student_id: p.student_id,
          name: p.name || null,
          branch: p.branch || null,
          program: p.program || null,
          semester: p.semester || null,
        };
      }
    }
    if (intent.requestedDataTypes.includes('attendance')) {
      studentContext.attendance = listAttendanceByStudent(targetStudentId);
      if (studentContext.attendance.length > 0) hasStudentData = true;
      consultedSummary.attendance = studentContext.attendance.map((a) => ({
        course_code: a.course_code,
        course_name: a.course_name,
        classes_conducted: a.classes_conducted,
        classes_attended: a.classes_attended,
        condonation_status: a.condonation_status,
      }));
    }
    if (intent.requestedDataTypes.includes('grades')) {
      studentContext.grades = listGradesByStudent(targetStudentId);
      if (studentContext.grades.length > 0) hasStudentData = true;
      consultedSummary.grades = studentContext.grades.map((g) => ({
        semester: g.semester,
        course_code: g.course_code,
        credits: g.credits,
        grade: g.grade,
        grade_points: g.grade_points,
        result_status: g.result_status,
      }));
    }
    if (intent.requestedDataTypes.includes('enrollments')) {
      studentContext.enrollments = listEnrollmentsByStudent(targetStudentId);
      if (studentContext.enrollments.length > 0) hasStudentData = true;
      consultedSummary.enrollments = studentContext.enrollments.map((e) => ({
        semester: e.semester,
        course_code: e.course_code,
        credits: e.credits,
        course_type: e.course_type,
        enrollment_status: e.enrollment_status,
      }));
    }
    if (intent.requestedDataTypes.includes('academic_history')) {
      studentContext.academicHistory = listAcademicHistoryByStudent(targetStudentId);
      if (studentContext.academicHistory.length > 0) hasStudentData = true;
      consultedSummary.academic_history = studentContext.academicHistory.map((h) => ({
        semester: h.semester,
        credits_registered: h.credits_registered,
        credits_earned: h.credits_earned,
        sgpa: h.sgpa,
        cgpa: h.cgpa,
        active_backlogs: h.active_backlogs,
        promotion_status: h.promotion_status,
      }));
    }
  }

  // Flag pending medical condonation & semester history gaps so answers never assume approval or invent missing semesters.
  const hasPendingCondonation = studentContext.attendance.some((a) =>
    /pending/i.test(a.condonation_status || '')
  );
  const historySems = new Set(studentContext.academicHistory.map((h) => h.semester).filter(Boolean));
  const gradeSems = Array.from(new Set(studentContext.grades.map((g) => g.semester).filter(Boolean)));
  const missingHistorySems = gradeSems.filter((s) => !historySems.has(s)).sort((a, b) => Number(a) - Number(b));

  // Step 4: Retrieve relevant chunks, then deduplicate & pick the smallest sufficient set.
  const docIndex = loadDocumentIndex();
  const retrieved: RetrievedChunk[] = docIndex
    ? retrieveRelevantChunks(question, docIndex.chunks, 8)
    : [];
  const selectedSources = selectSufficientSources(retrieved, question, intent);

  // Step 5: Execute deterministic Academic Engine module (only uses verified records + retrieved evidence).
  const calculation = runAcademicEngine(intent, studentContext, retrieved);
  const missingAttendanceForExam =
    Boolean(targetStudentId) &&
    intent.requestedDataTypes.includes('attendance') &&
    studentContext.attendance.length === 0;

  if (missingAttendanceForExam) {
    calculation.summary =
      `I couldn't find an attendance record for your account yet, so I can't confirm your individual examination eligibility. Missing attendance data is never treated as zero or ineligibility — please check with your faculty advisor or the academic office to verify your attendance.`;
  } else if (hasPendingCondonation) {
    calculation.summary =
      `${calculation.summary} Note: A medical condonation application is currently **pending review**. Submitting an application does not automatically grant condonation or make you eligible for the semester-end examination until it is formally reviewed and approved under the university regulations.`;
  } else if (missingHistorySems.length > 0 && /incomplete|missing|gap|history/i.test(qLower)) {
    calculation.summary =
      `Your academic history is currently missing semester summary records for **Semester ${missingHistorySems.join(', ')}**, even though course grades exist for those semesters. Missing summary records are not treated as zero or failure — please check with the academic office to confirm when they will be published.`;
  }

  // Public deduplicated citations sent to UI.
  const citations = selectedSources.map((s) => ({
    chunk_id: s.chunk_id,
    page_number: s.page_number,
    printed_page: s.printed_page,
    section_heading: s.section_heading,
    has_table: s.has_table,
    score: s.score,
    excerpt: s.excerpt,
  }));

  // If no document is uploaded yet, answer gracefully without internal jargon.
  if (!docIndex) {
    return {
      question,
      intent: {
        module: intent.module,
        needs_student_data: intent.needsStudentData,
        requested_data_types: intent.requestedDataTypes,
      },
      document_indexed: false,
      document_filename: null,
      public_pdf_url: null,
      target_student_id: targetStudentId,
      student_records_consulted: consultedSummary,
      calculation,
      citations: [],
      llm_used: false,
      llm_model: null,
      llm_error: null,
      answer:
        `The official KLH regulations document hasn't been uploaded and indexed yet, so I can't provide rules or thresholds right now.\n\n` +
        `Please ask an Admin Faculty member to upload **KLH_Document.pdf** in the Document Index section so I can answer with accurate citations.`,
    };
  }

  // Step 6: Build clean, minimal, advisor-focused context for Groq LLM.
  const evidenceBlock =
    selectedSources.length > 0
      ? selectedSources
          .map((s, i) => `Source ${i + 1} — Exact citation tag to use: ${s.citation_tag}\n${s.excerpt}`)
          .join('\n\n')
      : 'No matching passages were found in the indexed regulations document.';

  const personalContextBlock = !intent.needsStudentData
    ? 'This is a general university policy question. Do not reference missing personal records.'
    : !options.user
      ? 'The visitor is not signed in, so personal academic records cannot be checked. Answer the policy clearly and briefly mention that signing in allows checking their own record.'
      : !hasStudentData
        ? 'The question asks about personal standing or eligibility, but no matching record exists for this student account yet. Explain the applicable regulation clearly first, then politely note that their record could not be found and advise checking with their faculty or academic office. Never treat missing data as zero or ineligibility.'
        : `Verified student record summary:\n${JSON.stringify(consultedSummary, null, 2)}`;

  const calcContextBlock =
    hasStudentData && Object.keys(calculation.deterministic_values).length > 0
      ? `Verified numeric calculation results (incorporate naturally without dumping JSON or labels):\n${calculation.summary}\nValues: ${JSON.stringify(calculation.deterministic_values)}`
      : 'No personal numeric calculation is needed.';

  const userPrompt = [
    `Question: ${question}`,
    ``,
    styleGuidanceFor(intent.queryStyle),
    ``,
    `Personal record context:\n${personalContextBlock}`,
    ``,
    calcContextBlock,
    ``,
    `Authoritative excerpts from ${docIndex.meta.filename}:`,
    evidenceBlock,
  ].join('\n');

  // Step 7: Generate response via Groq (when key supplied), validate quality, and retry once if needed.
  let llmUsed = false;
  let llmModel: string | null = null;
  let llmError: string | null = null;
  let answer = '';

  if (options.groqApiKey && options.groqApiKey.trim()) {
    const firstAttempt = await callGroqCompletion({
      apiKey: options.groqApiKey,
      model: options.groqModel,
      systemPrompt: ADVISOR_SYSTEM_PROMPT,
      userPrompt,
    });

    if (firstAttempt.ok) {
      llmUsed = true;
      llmModel = firstAttempt.data.model;
      const check1 = sanitizeAndValidateResponse(
        firstAttempt.data.content,
        selectedSources,
        question,
        intent.needsStudentData,
        hasStudentData
      );
      answer = check1.cleanedAnswer;

      // Run one targeted refinement pass if quality checks flagged serious issues.
      if (check1.needsRetry && check1.issues.length > 0) {
        const retryPrompt = `${userPrompt}\n\nQuality correction required before sending:\n- ${check1.issues.join('\n- ')}\nRewrite the response naturally as a helpful university academic advisor.`;
        const secondAttempt = await callGroqCompletion({
          apiKey: options.groqApiKey,
          model: options.groqModel,
          systemPrompt: ADVISOR_SYSTEM_PROMPT,
          userPrompt: retryPrompt,
        });
        if (secondAttempt.ok) {
          const check2 = sanitizeAndValidateResponse(
            secondAttempt.data.content,
            selectedSources,
            question,
            intent.needsStudentData,
            hasStudentData
          );
          if (check2.cleanedAnswer.length >= 30) {
            answer = check2.cleanedAnswer;
          }
        }
      }
    } else {
      llmError = firstAttempt.error;
    }
  }

  // Natural academic-advisor fallback when no Groq key is entered or LLM failed.
  if (!answer) {
    answer = buildNaturalFallbackAnswer({
      question,
      intent,
      calculation,
      sources: selectedSources,
      docName: docIndex.meta.filename,
      hasStudentData,
      isGuest: !options.user,
      llmError,
    });
  }

  return {
    question,
    intent: {
      module: intent.module,
      needs_student_data: intent.needsStudentData,
      requested_data_types: intent.requestedDataTypes,
    },
    document_indexed: true,
    document_filename: docIndex.meta.filename,
    public_pdf_url: docIndex.meta.public_pdf_url ?? null,
    target_student_id: targetStudentId,
    student_records_consulted: consultedSummary,
    calculation,
    citations,
    llm_used: llmUsed,
    llm_model: llmModel,
    llm_error: llmError,
    answer,
  };
}

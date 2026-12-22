import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  FileText,
  KeyRound,
  RotateCcw,
  Send,
  Settings2,
} from 'lucide-react';
import { ApiError, apiRequest } from '../api.ts';
import type { DocumentMeta, RagQueryResult } from '../types.ts';
import { AdvisorMessageText } from './AdvisorMessageText.tsx';

interface AcademicAssistantPanelProps {
  token: string;
  accountType: 'student' | 'faculty';
  documentMeta: DocumentMeta | null;
  groqApiKey: string;
  onChangeGroqApiKey: (nextKey: string) => void;
  allowedModels: string[];
  defaultModel: string;
  targetStudentId?: string;
  initialQuestion?: string;
  onInitialQuestionConsumed?: () => void;
  onOpenPdfPage?: (pdfPage: number) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  timestamp: string;
  result?: RagQueryResult;
}

const SAMPLE_QUESTIONS = [
  'What is the minimum attendance needed for course promotion and to write the semester-end exam?',
  'Under absolute grading, what letter grade and grade point does 72% get?',
  'What is the maximum number of credits I can register for in a regular semester and summer term?',
  'What are the penalties for copying from unauthorised material and for impersonation?',
  'What are the conditions for First Class with Distinction?',
  'What is the difference between a Minor degree and a Double Major in additional credits required?',
];

export function AcademicAssistantPanel({
  token,
  accountType,
  documentMeta,
  groqApiKey,
  onChangeGroqApiKey,
  allowedModels,
  defaultModel,
  targetStudentId = '',
  initialQuestion = '',
  onInitialQuestionConsumed,
  onOpenPdfPage,
}: AcademicAssistantPanelProps) {
  const [question, setQuestion] = useState('');
  const [selectedModel, setSelectedModel] = useState(defaultModel || 'openai/gpt-oss-120b');
  const [studentIdInput, setStudentIdInput] = useState(targetStudentId);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [validatingKey, setValidatingKey] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const [expandedCalcs, setExpandedCalcs] = useState<Record<string, boolean>>({});
  const autoRanRef = useRef<string>('');
  const threadEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStudentIdInput(targetStudentId);
  }, [targetStudentId]);

  useEffect(() => {
    if (messages.length > 0 || asking) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, asking]);

  const runQuery = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: now,
      };
      setMessages((prev) => [...prev, userMsg]);
      setQuestion('');
      setAsking(true);

      try {
        const result = await apiRequest<RagQueryResult>('/api/rag/ask', {
          method: 'POST',
          token,
          headers: groqApiKey.trim() ? { 'X-Groq-Api-Key': groqApiKey.trim() } : {},
          body: {
            question: trimmed,
            model: selectedModel,
            ...(accountType === 'faculty' && studentIdInput.trim()
              ? { student_id: studentIdInput.trim() }
              : {}),
          },
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: result.answer,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            result,
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'error',
            text: err instanceof ApiError ? err.message : 'Failed to process your question.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setAsking(false);
      }
    },
    [token, groqApiKey, selectedModel, accountType, studentIdInput]
  );

  // Auto-run once when arriving from the Regulations Library or Home page.
  useEffect(() => {
    const trimmed = initialQuestion.trim();
    if (trimmed && autoRanRef.current !== trimmed) {
      autoRanRef.current = trimmed;
      runQuery(trimmed).finally(() => {
        onInitialQuestionConsumed?.();
      });
    }
  }, [initialQuestion, runQuery, onInitialQuestionConsumed]);

  const handleValidateKey = async () => {
    setKeyFeedback(null);
    if (!groqApiKey.trim()) {
      setKeyFeedback({ ok: false, message: 'Enter your Groq API key first.' });
      return;
    }
    setValidatingKey(true);
    try {
      await apiRequest<{ valid: boolean }>('/api/groq/validate', {
        method: 'POST',
        token,
        headers: { 'X-Groq-Api-Key': groqApiKey.trim() },
      });
      setKeyFeedback({
        ok: true,
        message: 'Key verified with Groq. Kept only in browser memory for this session.',
      });
    } catch (err) {
      setKeyFeedback({
        ok: false,
        message: err instanceof ApiError ? err.message : 'Key validation failed.',
      });
    } finally {
      setValidatingKey(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (asking || !question.trim()) return;
    await runQuery(question);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!asking && question.trim()) {
        runQuery(question);
      }
    }
  };

  const toggleCitation = (key: string) => {
    setExpandedCitations((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleCalc = (key: string) => {
    setExpandedCalcs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const docName = documentMeta?.filename || 'KLH_Document.pdf';
  const hasKey = Boolean(groqApiKey.trim());

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col min-h-[640px]">
      {/* Compact Top Bar: Authority + Collapsible Model/Key Settings */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <FileText className="w-4 h-4 text-[#9B1C2E] shrink-0 mt-0.5 sm:mt-0" />
          <div className="text-xs text-slate-600 min-w-0">
            <span className="font-semibold text-slate-900">
              {documentMeta ? docName : 'Regulations document not yet uploaded'}
            </span>
            {documentMeta ? (
              <>
                <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                <span>Official KLH Regulations</span>
              </>
            ) : null}
            {hasKey ? (
              <>
                <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                <span>Enhanced advisor replies enabled</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowKeyConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5 text-slate-500" />
            {showKeyConfig ? 'Hide API Settings' : 'API Settings'}
          </button>

          {onOpenPdfPage ? (
            <button
              type="button"
              onClick={() => onOpenPdfPage(1)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#9B1C2E] bg-white border border-slate-300 hover:bg-[#FDF2F4] rounded-md transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Open PDF
            </button>
          ) : null}

          {messages.length > 0 ? (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:text-slate-900 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              title="Clear conversation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {/* Collapsible Groq BYOK Settings */}
      {showKeyConfig ? (
        <div className="px-5 py-4 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2 mb-2.5">
            <KeyRound className="w-3.5 h-3.5 text-slate-500" />
            <h3 className="text-xs font-semibold text-slate-900">
              Groq API Configuration (Optional, Session Memory Only)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-6">
              <label htmlFor="groq-key" className="block text-[11px] font-medium text-slate-600 mb-1">
                Your Groq API Key (never saved to CSV, disk, or localStorage)
              </label>
              <input
                id="groq-key"
                type="password"
                autoComplete="off"
                value={groqApiKey}
                onChange={(e) => {
                  onChangeGroqApiKey(e.target.value);
                  setKeyFeedback(null);
                }}
                placeholder="gsk_..."
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
              />
            </div>
            <div className="md:col-span-4">
              <label htmlFor="groq-model" className="block text-[11px] font-medium text-slate-600 mb-1">
                Model
              </label>
              <select
                id="groq-model"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
              >
                {(allowedModels.length > 0
                  ? allowedModels
                  : ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile']
                ).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                onClick={handleValidateKey}
                disabled={validatingKey}
                className="w-full py-1.5 px-3 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
              >
                {validatingKey ? 'Checking…' : 'Validate Key'}
              </button>
            </div>
          </div>
          {keyFeedback ? (
            <p className={`mt-2 text-xs ${keyFeedback.ok ? 'text-emerald-700' : 'text-red-700'}`}>
              {keyFeedback.message}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Conversation Thread */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6 bg-[#FAF9F7]/60">
        {messages.length === 0 && !asking ? (
          <div className="max-w-2xl mx-auto py-8 text-center">
            <h3 className="text-base font-semibold text-slate-900">
              Ask about KLH academic regulations
            </h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Ask any question about attendance, grading, examinations, credits, minors,
              malpractice, or branch transfer. Answers are grounded strictly in{' '}
              <span className="font-medium text-slate-900">{docName}</span> with direct references
              to the exact sections and page numbers.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {SAMPLE_QUESTIONS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => runQuery(sample)}
                  className="text-xs text-slate-700 hover:text-[#9B1C2E] bg-white hover:bg-[#FDF2F4] border border-slate-200 hover:border-[#E7B5BC] rounded-lg px-3.5 py-2.5 leading-relaxed transition-colors"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-5">
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] bg-[#FDF2F4] border border-[#EBC6CC] text-slate-900 rounded-lg rounded-tr-sm px-4 py-3">
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                      <p className="mt-1.5 text-[11px] text-slate-500 text-right font-mono tabular-nums">
                        You · {msg.timestamp}
                      </p>
                    </div>
                  </div>
                );
              }

              if (msg.role === 'error') {
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div
                      role="alert"
                      className="max-w-[85%] bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-xs leading-relaxed"
                    >
                      <p className="font-semibold mb-0.5">Unable to complete request</p>
                      <p>{msg.text}</p>
                    </div>
                  </div>
                );
              }

              const item = msg.result!;
              const calcOpen = Boolean(expandedCalcs[msg.id]);
              const calcEntries = Object.entries(item.calculation.deterministic_values || {}).filter(
                ([k, v]) => v !== null && k !== 'courses_recorded'
              );
              const showCalcToggle =
                item.intent.needs_student_data &&
                Boolean(item.target_student_id) &&
                calcEntries.length > 0;

              return (
                <div key={msg.id} className="flex justify-start">
                  <article className="w-full max-w-[90%] bg-white border border-slate-200 rounded-lg rounded-tl-sm p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 text-[11px] text-slate-500">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">Academic Advisor</span>
                        {accountType === 'faculty' && item.target_student_id ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Student {item.target_student_id}
                            </span>
                          </>
                        ) : null}
                      </div>
                      <span className="font-mono tabular-nums">{msg.timestamp}</span>
                    </div>

                    <AdvisorMessageText text={item.answer} onOpenPdfPage={onOpenPdfPage} />

                    {/* Compact, deduplicated source cards */}
                    {item.citations.length > 0 ? (
                      <div className="pt-3 border-t border-slate-100 space-y-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                          Supporting Sources
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {item.citations.map((cit) => {
                            const rowKey = `${msg.id}-${cit.chunk_id}`;
                            const isOpen = Boolean(expandedCitations[rowKey]);
                            return (
                              <div
                                key={cit.chunk_id}
                                className="border border-slate-200 bg-slate-50/60 rounded-md p-3 flex flex-col justify-between gap-2"
                              >
                                <div className="space-y-1">
                                  <p className="text-xs font-semibold text-slate-900 leading-snug">
                                    {cit.section_heading}
                                  </p>
                                  <p className="text-[11px] font-mono tabular-nums text-slate-600">
                                    {cit.printed_page != null
                                      ? `Printed Page ${cit.printed_page} · PDF Page ${cit.page_number}`
                                      : `PDF Page ${cit.page_number}`}
                                  </p>
                                </div>

                                <div className="flex items-center justify-between gap-3 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => toggleCitation(rowKey)}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 transition-colors"
                                  >
                                    {isOpen ? 'Hide passage' : 'View passage'}
                                    {isOpen ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>
                                  {onOpenPdfPage ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenPdfPage(cit.page_number)}
                                      className="text-[11px] font-medium text-[#9B1C2E] hover:underline whitespace-nowrap shrink-0"
                                    >
                                      Open PDF
                                    </button>
                                  ) : null}
                                </div>

                                {isOpen ? (
                                  <pre className="mt-1 pt-2 border-t border-slate-200 text-[11px] font-mono text-slate-700 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                                    {cit.excerpt}
                                  </pre>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {/* Optional Calculation Breakdown (only when personal numeric data was evaluated) */}
                    {showCalcToggle ? (
                      <div className="pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => toggleCalc(msg.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
                        >
                          <Calculator className="w-3.5 h-3.5 text-slate-400" />
                          Calculation Breakdown
                          {calcOpen ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>

                        {calcOpen ? (
                          <div className="mt-2.5 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                              {calcEntries.map(([k, v]) => (
                                <div key={k} className="flex justify-between gap-4 text-xs">
                                  <dt className="text-slate-500 capitalize">
                                    {k.replace(/_/g, ' ')}
                                  </dt>
                                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                                    {String(v)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                </div>
              );
            })}

            {asking ? (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200 rounded-lg rounded-tl-sm px-4 py-3 text-xs text-slate-600">
                  Retrieving relevant passages from {docName} and evaluating rules…
                </div>
              </div>
            ) : null}

            <div ref={threadEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Chat Composer */}
      <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white px-5 py-4 space-y-2.5">
        {accountType === 'faculty' ? (
          <div className="flex items-center gap-2">
            <label htmlFor="rag-stu-id" className="text-xs text-slate-500 whitespace-nowrap">
              Optional Student ID context:
            </label>
            <input
              id="rag-stu-id"
              type="text"
              value={studentIdInput}
              onChange={(e) => setStudentIdInput(e.target.value)}
              placeholder="Enter student ID"
              className="w-40 px-2.5 py-1 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
            />
          </div>
        ) : null}

        <div className="flex items-end gap-2.5">
          <textarea
            id="rag-question"
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question about attendance, grading, exams, credits, minors, malpractice, or branch transfer… (Enter to send)"
            className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="inline-flex items-center justify-center gap-1.5 h-[42px] px-4 bg-[#9B1C2E] hover:bg-[#7F1524] disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{asking ? 'Sending…' : 'Send'}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          Press Enter to send · Shift+Enter for a new line · Answers are grounded strictly in{' '}
          {docName}.
        </p>
      </form>
    </div>
  );
}

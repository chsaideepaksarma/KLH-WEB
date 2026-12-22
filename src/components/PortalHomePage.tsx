import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, FileText, GraduationCap, MessageSquareText } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { AuthStatus, RegulationSection } from '../types.ts';
import type { PortalRoute } from './PortalHeader.tsx';

interface PortalHomePageProps {
  authStatus: AuthStatus;
  onNavigate: (route: PortalRoute, opts?: { section?: string; pdfPage?: number; question?: string }) => void;
}

const PORTAL_MODULES: Array<{
  route: PortalRoute;
  title: string;
  description: string;
  action: string;
  icon: typeof BookOpen;
}> = [
  {
    route: '/regulations',
    title: 'Regulations Library',
    description: 'Browse every indexed chapter, clause, and table extracted from the Y25 B.Tech. AI & DS handbook.',
    action: 'Browse sections',
    icon: BookOpen,
  },
  {
    route: '/assistant',
    title: 'Rules Assistant',
    description: 'Sign in to ask questions in plain English and get answers strictly cited with section heading and page number.',
    action: 'Ask a question',
    icon: MessageSquareText,
  },
  {
    route: '/handbook',
    title: 'PDF Handbook',
    description: 'Open the original 28-page KLH_Document.pdf inline with a synchronized section directory.',
    action: 'Open handbook',
    icon: FileText,
  },
  {
    route: '/login',
    title: 'Student & Faculty Portal',
    description: 'Sign in with your university ID to view academic records, manage courses, or oversee department data.',
    action: 'Sign in',
    icon: GraduationCap,
  },
];

export function PortalHomePage({ authStatus, onNavigate }: PortalHomePageProps) {
  const [sections, setSections] = useState<RegulationSection[]>([]);
  const [loadingSections, setLoadingSections] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<{ indexed: boolean; sections: RegulationSection[] }>('/api/public/regulations/sections')
      .then((res) => {
        if (active) setSections(res.sections || []);
      })
      .catch(() => {
        if (active) setSections([]);
      })
      .finally(() => {
        if (active) setLoadingSections(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus.document?.chunk_count]);

  const docMeta = authStatus.document;

  return (
    <div className="bg-[#F8F9FA]">
      {/* Hero section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#9B1C2E]">
              Koneru Lakshmaiah Education Foundation · Y25 B.Tech. AI &amp; Data Science
            </p>
            <h1 className="mt-4 text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Academic rules, regulations, and student records in one portal.
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-2xl">
              Search the official Y25 academic handbook, check attendance and grading policies
              with verified page references, or sign in to access your student or faculty portal.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => onNavigate('/assistant')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap"
              >
                Ask Rules Assistant
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/regulations')}
                className="text-sm font-medium text-slate-700 hover:text-[#9B1C2E] underline underline-offset-4 transition-colors whitespace-nowrap"
              >
                Browse Regulations Library
              </button>
            </div>
          </div>

          {/* Right institutional handbook index summary */}
          <div className="lg:col-span-5 bg-[#F8F9FA] border border-slate-200 rounded-lg p-7 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Indexed Authority Document</p>
              <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
                {docMeta ? docMeta.filename : 'KLH_Document.pdf'}
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                All regulatory answers are retrieved strictly from this document. Outside university
                rules and fabricated constants are never used.
              </p>

              <dl className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-2 gap-5">
                <div>
                  <dt className="text-xs text-slate-500">PDF Pages</dt>
                  <dd className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                    {docMeta ? docMeta.page_count : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Indexed Chunks</dt>
                  <dd className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                    {docMeta ? docMeta.chunk_count : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Table-Aware Chunks</dt>
                  <dd className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                    {docMeta ? docMeta.table_chunk_count : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Sections Detected</dt>
                  <dd className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900">
                    {loadingSections ? '…' : sections.length}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500">
                Y25 B.Tech. AI &amp; Data Science
              </span>
              <button
                type="button"
                onClick={() => onNavigate('/handbook')}
                className="text-xs font-medium text-[#9B1C2E] hover:underline whitespace-nowrap"
              >
                View full PDF
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4-column Portal Directory Row */}
      <section className="max-w-7xl mx-auto px-6 py-14">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Portal Directory
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Navigate directly to dedicated pages for regulations, live queries, the PDF handbook, and accounts.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {PORTAL_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.route}
                type="button"
                onClick={() => onNavigate(mod.route)}
                className="group bg-white border border-slate-200 hover:border-[#9B1C2E]/50 rounded-lg p-6 text-left flex flex-col justify-between transition-colors"
              >
                <div>
                  <Icon className="w-5 h-5 text-[#9B1C2E]" strokeWidth={1.75} />
                  <h3 className="mt-4 text-base font-semibold text-slate-900 group-hover:text-[#9B1C2E] transition-colors">
                    {mod.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {mod.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 group-hover:text-[#9B1C2E]">
                  {mod.action}
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Extracted Handbook Chapters */}
      <section className="max-w-7xl mx-auto px-6 pb-16">
        <div className="bg-white border border-slate-200 rounded-lg p-7">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Regulations Chapters Extracted from KLH_Document.pdf
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Select any heading to read its indexed clauses, tables, and page references.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/assistant')}
              className="text-xs font-medium text-[#9B1C2E] hover:underline whitespace-nowrap shrink-0"
            >
              Ask the Academic Rules Assistant →
            </button>
          </div>

          {loadingSections ? (
            <p className="py-8 text-sm text-slate-500">Loading indexed sections…</p>
          ) : sections.length === 0 ? (
            <p className="py-8 text-sm text-slate-500">
              No sections indexed yet. Sign in as Admin Faculty to upload KLH_Document.pdf.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 grid grid-cols-1 md:grid-cols-2 md:gap-x-10 md:divide-y-0">
              {sections.slice(0, 16).map((sec) => {
                const printedLabel =
                  sec.first_printed_page != null
                    ? sec.last_printed_page != null && sec.last_printed_page !== sec.first_printed_page
                      ? `Pages ${sec.first_printed_page}–${sec.last_printed_page}`
                      : `Page ${sec.first_printed_page}`
                    : `PDF p.${sec.first_pdf_page}`;
                return (
                  <button
                    key={`${sec.section_heading}-${sec.first_pdf_page}`}
                    type="button"
                    onClick={() => onNavigate('/regulations', { section: sec.section_heading })}
                    className="py-3 border-b border-slate-100 flex items-baseline justify-between gap-4 text-left hover:text-[#9B1C2E] transition-colors"
                  >
                    <span className="text-sm text-slate-800 hover:text-[#9B1C2E] truncate">
                      {sec.section_heading}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                      {printedLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {sections.length > 16 ? (
            <div className="mt-5 pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate('/regulations')}
                className="text-xs font-medium text-[#9B1C2E] hover:underline"
              >
                View all {sections.length} indexed sections →
              </button>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FileText, MessageSquareText, Search } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { DocumentMeta, RegulationChunk, RegulationSection } from '../types.ts';

interface RegulationsLibraryPageProps {
  initialSection?: string;
  onOpenPdfPage: (pdfPage: number) => void;
  onAskQuestion: (question: string) => void;
}

export function RegulationsLibraryPage({
  initialSection = '',
  onOpenPdfPage,
  onAskQuestion,
}: RegulationsLibraryPageProps) {
  const [meta, setMeta] = useState<DocumentMeta | null>(null);
  const [sections, setSections] = useState<RegulationSection[]>([]);
  const [selectedSection, setSelectedSection] = useState(initialSection);
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [chunks, setChunks] = useState<RegulationChunk[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSelectedSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    let active = true;
    apiRequest<{ indexed: boolean; meta: DocumentMeta | null; sections: RegulationSection[] }>(
      '/api/public/regulations/sections'
    )
      .then((res) => {
        if (active) {
          setMeta(res.meta);
          setSections(res.sections || []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadChunks = useCallback(async (section: string, q: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (section) params.set('section', section);
      if (q) params.set('q', q);
      const res = await apiRequest<{
        indexed: boolean;
        total_matches: number;
        chunks: RegulationChunk[];
      }>(`/api/public/regulations/chunks?${params.toString()}`);
      setChunks(res.chunks || []);
      setTotalMatches(res.total_matches || 0);
    } catch {
      setChunks([]);
      setTotalMatches(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChunks(selectedSection, activeQuery);
  }, [selectedSection, activeQuery, loadChunks]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const clearFilters = () => {
    setSearchInput('');
    setActiveQuery('');
    setSelectedSection('');
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="mb-7 pb-5 border-b border-slate-200 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Regulations Library
            {meta ? (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{meta.filename}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{meta.page_count} PDF pages</span>
              </>
            ) : null}
          </p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-slate-900">
            Academic Regulations Explorer
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Filter extracted regulation passages by section heading or keyword. Every entry shows
            both the printed document page and the PDF page number.
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2 w-full md:w-96 shrink-0">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search keyword (e.g., condonation, CGPA)"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-xs font-medium rounded-md whitespace-nowrap"
          >
            Search
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left section directory */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 lg:sticky lg:top-24">
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-100">
            <h2 className="text-xs font-semibold text-slate-900">
              Document Sections ({sections.length})
            </h2>
            {(selectedSection || activeQuery) ? (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs text-[#9B1C2E] hover:underline"
              >
                Reset
              </button>
            ) : null}
          </div>

          <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100 pr-1">
            <button
              type="button"
              onClick={() => setSelectedSection('')}
              className={`w-full text-left py-2 px-2.5 text-xs rounded transition-colors ${
                selectedSection === ''
                  ? 'bg-[#FDF2F4] text-[#9B1C2E] font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Sections ({meta?.chunk_count ?? 0} chunks)
            </button>
            {sections.map((sec) => {
              const active = selectedSection === sec.section_heading;
              const pageText =
                sec.first_printed_page != null
                  ? `p.${sec.first_printed_page}`
                  : `PDF ${sec.first_pdf_page}`;
              return (
                <button
                  key={`${sec.section_heading}-${sec.first_pdf_page}`}
                  type="button"
                  onClick={() => setSelectedSection(sec.section_heading)}
                  className={`w-full text-left py-2 px-2.5 flex items-baseline justify-between gap-2 text-xs rounded transition-colors ${
                    active
                      ? 'bg-[#FDF2F4] text-[#9B1C2E] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{sec.section_heading}</span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                    {pageText}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right passages reader */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Showing {chunks.length} of {totalMatches} indexed passage{totalMatches === 1 ? '' : 's'}
              {selectedSection ? ` in "${selectedSection}"` : ''}
              {activeQuery ? ` matching "${activeQuery}"` : ''}
            </span>
          </div>

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">
              Loading regulation passages…
            </div>
          ) : chunks.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-lg p-10 text-center">
              <p className="text-sm font-medium text-slate-900">No matching passages found</p>
              <p className="mt-1 text-xs text-slate-500">
                Try another keyword or clear the active section filter.
              </p>
            </div>
          ) : (
            chunks.map((chunk) => (
              <article
                key={chunk.chunk_id}
                className="bg-white border border-slate-200 rounded-lg p-6 space-y-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {chunk.section_heading}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                      {chunk.printed_page != null
                        ? `Printed Page ${chunk.printed_page} · PDF Page ${chunk.page_number}`
                        : `PDF Page ${chunk.page_number}`}
                      {chunk.has_table ? ' · Contains table' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenPdfPage(chunk.page_number)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View PDF page
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAskQuestion(
                          `Explain the academic rules in the section "${chunk.section_heading}" from KLH_Document.pdf.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9B1C2E] hover:underline whitespace-nowrap"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      Ask Assistant
                    </button>
                  </div>
                </div>

                <pre className="text-xs sm:text-[13px] font-sans text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {chunk.content}
                </pre>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

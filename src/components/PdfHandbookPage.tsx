import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import { apiRequest } from '../api.ts';
import type { DocumentMeta, RegulationChunk, RegulationSection } from '../types.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const DEFAULT_PDF_URL = '/assets/aistudio/Problem_1_KLH_Document_5de2bb56.pdf';

interface PdfHandbookPageProps {
  initialPage?: number;
}

export function PdfHandbookPage({ initialPage = 1 }: PdfHandbookPageProps) {
  const [pdfPage, setPdfPage] = useState(initialPage || 1);
  const [pageInput, setPageInput] = useState(String(initialPage || 1));
  const [selectedSectionKey, setSelectedSectionKey] = useState<string | null>(null);
  const [meta, setMeta] = useState<DocumentMeta | null>(null);
  const [sections, setSections] = useState<RegulationSection[]>([]);
  const [viewMode, setViewMode] = useState<'pdf' | 'text'>('pdf');

  // PDF.js document & canvas rendering state
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(28);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [renderingPage, setRenderingPage] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(0);

  // Extracted text fallback / alternate view for current page
  const [pageChunks, setPageChunks] = useState<RegulationChunk[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportBoxRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  useEffect(() => {
    const next = Math.max(1, initialPage || 1);
    setPdfPage(next);
    setPageInput(String(next));
    setSelectedSectionKey(null);
  }, [initialPage]);

  useEffect(() => {
    setPageInput(String(pdfPage));
  }, [pdfPage]);

  // Fetch metadata & indexed sections list
  useEffect(() => {
    let active = true;
    apiRequest<{ indexed: boolean; meta: DocumentMeta | null; sections: RegulationSection[] }>(
      '/api/public/regulations/sections'
    )
      .then((res) => {
        if (!active) return;
        setMeta(res.meta);
        setSections(res.sections || []);
        if (res.meta?.page_count) {
          setNumPages(res.meta.page_count);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const pdfUrl = meta?.public_pdf_url || DEFAULT_PDF_URL;

  // Fetch the PDF bytes once and load into PDF.js (avoids browser-blocked PDF iframes)
  useEffect(() => {
    let active = true;
    let activeLoadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    setLoadingPdf(true);
    setPdfError(null);

    const load = async () => {
      try {
        const response = await fetch(pdfUrl, { credentials: 'same-origin' });
        if (!response.ok) {
          throw new Error(`Unable to fetch PDF (${response.status})`);
        }
        const buffer = await response.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        activeLoadingTask = loadingTask;
        const doc = await loadingTask.promise;
        if (!active) {
          await loadingTask.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPdfPage((prev) => Math.min(Math.max(1, prev), doc.numPages));
      } catch (err) {
        if (!active) return;
        setPdfDoc(null);
        setPdfError(
          err instanceof Error
            ? `Unable to render the PDF preview (${err.message}). Showing extracted handbook text instead.`
            : 'Unable to render the PDF preview. Showing extracted handbook text instead.'
        );
        setViewMode('text');
      } finally {
        if (active) setLoadingPdf(false);
      }
    };

    void load();

    return () => {
      active = false;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      if (activeLoadingTask) {
        void activeLoadingTask.destroy();
      }
    };
  }, [pdfUrl]);

  // Track viewer container width for crisp fit-width rendering
  useEffect(() => {
    const el = viewportBoxRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = Math.floor(el.clientWidth - 32); // account for horizontal padding
      if (nextWidth > 0) setContainerWidth(nextWidth);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewMode]);

  // Render the active page onto <canvas> at device pixel ratio
  useEffect(() => {
    if (viewMode !== 'pdf' || !pdfDoc || !canvasRef.current) return;

    let cancelled = false;
    const safePage = Math.min(Math.max(1, pdfPage), pdfDoc.numPages);

    const renderPage = async () => {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }

      setRenderingPage(true);
      try {
        const page = await pdfDoc.getPage(safePage);
        if (cancelled || !canvasRef.current) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const availableWidth = containerWidth > 0 ? Math.min(containerWidth, 960) : 760;
        const fitScale = availableWidth / baseViewport.width;
        const cssScale = Math.max(0.5, fitScale * zoom);
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);

        const viewport = page.getViewport({ scale: cssScale });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const renderContext = {
          canvasContext: ctx,
          canvas,
          viewport,
          transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
        };

        const task = page.render(renderContext);
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          renderTaskRef.current = null;
        }
      } catch (err) {
        // Ignore cancellations triggered by fast page jumps
        const isCancelled =
          err instanceof Error &&
          (err.name === 'RenderingCancelledException' || /cancel/i.test(err.message));
        if (!isCancelled && !cancelled) {
          setPdfError('Unable to display this PDF page. Showing extracted handbook text instead.');
          setViewMode('text');
        }
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pdfPage, zoom, containerWidth, viewMode]);

  // Fetch indexed text chunks for the active page when viewing Extracted Text mode
  useEffect(() => {
    if (viewMode !== 'text') return;
    let active = true;
    setLoadingChunks(true);
    apiRequest<{ indexed: boolean; chunks: RegulationChunk[] }>(
      `/api/public/regulations/chunks?page=${pdfPage}`
    )
      .then((res) => {
        if (active) setPageChunks(res.chunks || []);
      })
      .catch(() => {
        if (active) setPageChunks([]);
      })
      .finally(() => {
        if (active) setLoadingChunks(false);
      });
    return () => {
      active = false;
    };
  }, [viewMode, pdfPage]);

  const goToPage = useCallback(
    (next: number, sectionKey: string | null = null) => {
      const clamped = Math.min(Math.max(1, Math.round(next)), numPages || 28);
      setPdfPage(clamped);
      setSelectedSectionKey(sectionKey);
      if (viewportBoxRef.current) {
        viewportBoxRef.current.scrollTop = 0;
      }
    },
    [numPages]
  );

  // Keyboard navigation (Left/Right arrow keys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft' && pdfPage > 1) {
        goToPage(pdfPage - 1);
      } else if (e.key === 'ArrowRight' && pdfPage < numPages) {
        goToPage(pdfPage + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdfPage, numPages, goToPage]);

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isFinite(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(pdfPage));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="mb-6 pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Official Source Document
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{numPages} PDF pages</span>
          </p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-slate-900">
            KLH Regulations PDF Handbook
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Inspect the original regulation pages and tables side-by-side with the section index.
          </p>
        </div>

        <a
          href={pdfUrl}
          download={meta?.filename || 'KLH_Document.pdf'}
          className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Download PDF
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left jump rail */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-100">
            <h2 className="text-xs font-semibold text-slate-900">Jump to Section</h2>
            <span className="font-mono tabular-nums text-[11px] text-slate-500">
              PDF p.{pdfPage}
            </span>
          </div>
          <div className="max-h-[68vh] overflow-y-auto divide-y divide-slate-100 pr-1">
            {sections.map((sec) => {
              const key = `${sec.section_heading}-${sec.first_pdf_page}`;
              const active = selectedSectionKey
                ? selectedSectionKey === key
                : pdfPage === sec.first_pdf_page;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => goToPage(sec.first_pdf_page, key)}
                  className={`w-full text-left py-2 px-2 flex items-baseline justify-between gap-2 text-xs rounded transition-colors ${
                    active
                      ? 'bg-[#FDF2F4] text-[#9B1C2E] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{sec.section_heading}</span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                    p.{sec.first_printed_page ?? sec.first_pdf_page}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right inline PDF viewer */}
        <div className="lg:col-span-9 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-700 font-medium min-w-0">
              <FileText className="w-4 h-4 text-[#9B1C2E] shrink-0" />
              <span className="truncate">{meta?.filename || 'KLH_Document.pdf'}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* View mode switch */}
              <div
                className="inline-flex rounded-md border border-slate-300 bg-white overflow-hidden"
                role="tablist"
                aria-label="Handbook view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'pdf'}
                  onClick={() => {
                    setPdfError(null);
                    setViewMode('pdf');
                  }}
                  className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === 'pdf'
                      ? 'bg-[#9B1C2E] text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  PDF Page
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'text'}
                  onClick={() => setViewMode('text')}
                  className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === 'text'
                      ? 'bg-[#9B1C2E] text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Extracted Text
                </button>
              </div>

              {/* Zoom controls (PDF mode only) */}
              {viewMode === 'pdf' ? (
                <div className="hidden sm:flex items-center gap-1 border border-slate-300 bg-white rounded-md px-1 py-0.5">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    disabled={zoom <= 0.75}
                    onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))}
                    className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-40"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-slate-700 w-10 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    disabled={zoom >= 1.9}
                    onClick={() => setZoom((z) => Math.min(1.9, Math.round((z + 0.15) * 100) / 100))}
                    className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-40"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Reset zoom to fit width"
                    title="Fit width"
                    onClick={() => setZoom(1)}
                    className="p-1 text-slate-600 hover:text-slate-900 border-l border-slate-200 ml-0.5 pl-1.5"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                </div>
              ) : null}

              {/* Page navigation */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={pdfPage <= 1}
                  onClick={() => goToPage(pdfPage - 1)}
                  aria-label="Previous page"
                  className="inline-flex items-center gap-0.5 px-2 py-1 text-xs border border-slate-300 bg-white hover:bg-slate-50 rounded disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <form onSubmit={handlePageSubmit} className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Current PDF page"
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    onBlur={handlePageSubmit}
                    className="w-11 px-1.5 py-1 text-xs font-mono tabular-nums text-center border border-slate-300 bg-white rounded focus:outline-none focus:ring-1 focus:ring-[#9B1C2E] focus:border-[#9B1C2E]"
                  />
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    / {numPages}
                  </span>
                </form>
                <button
                  type="button"
                  disabled={pdfPage >= numPages}
                  onClick={() => goToPage(pdfPage + 1)}
                  aria-label="Next page"
                  className="inline-flex items-center gap-0.5 px-2 py-1 text-xs border border-slate-300 bg-white hover:bg-slate-50 rounded disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {pdfError ? (
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
              {pdfError}
            </div>
          ) : null}

          <div
            ref={viewportBoxRef}
            className="w-full h-[74vh] overflow-auto bg-slate-100 p-4 flex flex-col items-center"
          >
            {viewMode === 'pdf' ? (
              loadingPdf ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin text-[#9B1C2E]" />
                  <span>Loading official handbook pages…</span>
                </div>
              ) : (
                <div className="relative bg-white shadow-sm border border-slate-200">
                  {renderingPage ? (
                    <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10">
                      <Loader2 className="w-5 h-5 animate-spin text-[#9B1C2E]" />
                    </div>
                  ) : null}
                  <canvas
                    ref={canvasRef}
                    aria-label={`KLH Academic Regulations PDF page ${pdfPage}`}
                    className="block max-w-none"
                  />
                </div>
              )
            ) : (
              <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-md p-6 space-y-5 self-stretch mx-auto">
                <div className="pb-3 border-b border-slate-100 flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Extracted Content — PDF Page {pdfPage}
                  </h3>
                  {pageChunks[0]?.printed_page != null ? (
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      Printed p.{pageChunks[0].printed_page}
                    </span>
                  ) : null}
                </div>

                {loadingChunks ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-[#9B1C2E]" />
                    <span>Loading extracted text…</span>
                  </div>
                ) : pageChunks.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500">
                    No extracted text was indexed for PDF page {pdfPage}.
                  </p>
                ) : (
                  <div className="space-y-6">
                    {pageChunks.map((chunk) => (
                      <section
                        key={chunk.chunk_id}
                        className="pb-5 border-b border-slate-100 last:border-b-0 last:pb-0"
                      >
                        <div className="flex items-baseline justify-between gap-3 mb-2">
                          <h4 className="text-sm font-semibold text-[#9B1C2E]">
                            {chunk.section_heading}
                          </h4>
                          {chunk.has_table ? (
                            <span className="text-[11px] font-medium text-slate-500">
                              Contains table data
                            </span>
                          ) : null}
                        </div>
                        <pre className="whitespace-pre-wrap break-words font-sans text-sm text-slate-700 leading-relaxed">
                          {chunk.content}
                        </pre>
                      </section>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useRef, useState } from 'react';
import { FileText, Trash2, Upload } from 'lucide-react';
import { ApiError, apiRequest } from '../api.ts';
import type { DocumentMeta } from '../types.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { ToastBanner, type ToastMessage } from './ToastBanner.tsx';

interface AdminDocumentPanelProps {
  token: string;
  documentMeta: DocumentMeta | null;
  onDocumentUpdated: () => Promise<void>;
}

export function AdminDocumentPanel({
  token,
  documentMeta,
  onDocumentUpdated,
}: AdminDocumentPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest<{ indexed: boolean; meta: DocumentMeta }>(
        '/api/admin/documents/upload',
        {
          method: 'POST',
          token,
          body: formData,
          isFormData: true,
        }
      );
      setToast({
        id: Date.now(),
        kind: 'success',
        text: `Indexed ${res.meta.filename}: ${res.meta.page_count} pages split into ${res.meta.chunk_count} searchable chunks.`,
      });
      await onDocumentUpdated();
    } catch (err) {
      setToast({
        id: Date.now(),
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'PDF upload and indexing failed.',
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      await apiRequest('/api/admin/documents', {
        method: 'DELETE',
        token,
      });
      setToast({
        id: Date.now(),
        kind: 'success',
        text: 'Cleared indexed regulations document.',
      });
      setConfirmOpen(false);
      await onDocumentUpdated();
    } catch (err) {
      setToast({
        id: Date.now(),
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to clear document index.',
      });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Official Regulations Authority (KLH_Document.pdf)
          </h3>
          <p className="mt-1 text-sm text-slate-600 leading-relaxed max-w-2xl">
            Upload the official KLH regulations PDF. The backend extracts text and row-aligned
            table data page by page, preserves section headings and exact page numbers, and builds
            the hybrid BM25 + cosine retrieval index used by all students and faculty.
          </p>
        </div>

        <div className="border border-dashed border-slate-300 rounded-lg px-6 py-8 text-center bg-slate-50/50">
          <Upload className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="mt-2.5 text-sm font-medium text-slate-900">
            {uploading ? 'Extracting text and indexing pages…' : 'Select KLH_Document.pdf to index'}
          </p>
          <p className="mt-1 text-xs text-slate-500">PDF files up to 25 MB. Re-uploading replaces the current index.</p>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => handleUpload(e.target.files?.[0])}
            className="hidden"
            id="klh-pdf-upload"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="mt-4 inline-flex items-center gap-2 py-2 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] disabled:opacity-60 text-white text-xs font-medium rounded-md transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Indexing…' : 'Choose PDF File'}
          </button>
        </div>
      </div>

      {documentMeta ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <FileText className="w-5 h-5 text-[#9B1C2E] mt-0.5 shrink-0" />
              <div>
                <h4 className="text-sm font-semibold text-slate-900">{documentMeta.filename}</h4>
                <p className="mt-1 text-xs text-slate-500">
                  Uploaded by <span className="font-mono">{documentMeta.uploaded_by}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{new Date(documentMeta.uploaded_at).toLocaleString()}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={removing}
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 py-1.5 px-3 border border-slate-300 hover:border-red-300 hover:text-red-700 text-slate-600 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {removing ? 'Removing…' : 'Clear Index'}
            </button>
          </div>

          <dl className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <dt className="text-xs text-slate-500">Total Pages Extracted</dt>
              <dd className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {documentMeta.page_count}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Searchable Chunks</dt>
              <dd className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {documentMeta.chunk_count}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Table-Aware Chunks</dt>
              <dd className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900">
                {documentMeta.table_chunk_count}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title="Clear indexed regulations document?"
        description="The Academic Rules Assistant will not be able to answer regulation questions until a PDF is uploaded and indexed again."
        confirmLabel="Clear Index"
        busy={removing}
        onConfirm={handleRemove}
        onCancel={() => setConfirmOpen(false)}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const isSuccess = toast.kind === 'success';
  return (
    <div
      role={isSuccess ? 'status' : 'alert'}
      className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] bg-white border rounded-lg shadow-lg px-4 py-3 flex items-start gap-3 transition-opacity"
      style={{
        borderColor: isSuccess ? '#bbf7d0' : '#fecaca',
      }}
    >
      {isSuccess ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
      ) : (
        <AlertCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
      )}
      <p className={`text-xs leading-relaxed flex-1 ${isSuccess ? 'text-emerald-900' : 'text-red-900'}`}>
        {toast.text}
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-slate-400 hover:text-slate-700 shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

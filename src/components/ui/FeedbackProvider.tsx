'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { Button } from './primitives';

type ToastTone = 'success' | 'danger' | 'warning' | 'info';

interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
}

interface FeedbackContextValue {
  toast: {
    success: (message: string) => void;
    error: (message: string) => void;
    warning: (message: string) => void;
    info: (message: string) => void;
  };
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue>({
  toast: {
    success: () => {},
    error: () => {},
    warning: () => {},
    info: () => {},
  },
  confirm: async () => false,
});

export function useFeedback() {
  return useContext(FeedbackContext);
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    opts: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const pushToast = useCallback((tone: ToastTone, message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ opts, resolve });
    });
  }, []);

  const handleConfirmChoice = (ok: boolean) => {
    if (confirmState) {
      confirmState.resolve(ok);
      setConfirmState(null);
    }
  };

  const toneStyles: Record<ToastTone, string> = {
    success: 'bg-white border-l-4 border-l-[#17c666] border-[#d7e8df] text-[#1c232f]',
    danger: 'bg-white border-l-4 border-l-[#ea4d4d] border-[#f3d6d6] text-[#1c232f]',
    warning: 'bg-white border-l-4 border-l-[#ffa21d] border-[#f5e4c8] text-[#1c232f]',
    info: 'bg-white border-l-4 border-l-[#7267ef] border-[#dedbfa] text-[#1c232f]',
  };

  const toneIcon: Record<ToastTone, React.ReactNode> = {
    success: <CheckCircle2 className="h-5 w-5 text-[#17c666] shrink-0" />,
    danger: <XCircle className="h-5 w-5 text-[#ea4d4d] shrink-0" />,
    warning: <AlertTriangle className="h-5 w-5 text-[#ffa21d] shrink-0" />,
    info: <Info className="h-5 w-5 text-[#7267ef] shrink-0" />,
  };

  return (
    <FeedbackContext.Provider
      value={{
        toast: {
          success: (m) => pushToast('success', m),
          error: (m) => pushToast('danger', m),
          warning: (m) => pushToast('warning', m),
          info: (m) => pushToast('info', m),
        },
        confirm,
      }}
    >
      {children}

      {/* Floating Toast Container (below mobile topbar, top-right on desktop — never covers header buttons!) */}
      <div className="fixed top-[68px] inset-x-3 sm:left-auto sm:top-5 sm:right-5 z-[80] flex flex-col gap-2 sm:w-[380px] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg text-sm ${toneStyles[t.tone]}`}
          >
            <div className="mt-0.5">{toneIcon[t.tone]}</div>
            <div className="flex-1 text-[13px] font-medium leading-snug">{t.message}</div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-[#8996a4] hover:text-[#1c232f] p-0.5 cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Reusable Styled Confirm Dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#131920]/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${
                  confirmState.opts.variant === 'warning'
                    ? 'bg-[#fff5e6] text-[#ffa21d]'
                    : confirmState.opts.variant === 'primary'
                      ? 'bg-[#f0effd] text-[#7267ef]'
                      : 'bg-[#fdecec] text-[#ea4d4d]'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1c232f]">{confirmState.opts.title}</h3>
                <p className="mt-1 text-sm text-[#6c757d] leading-relaxed">{confirmState.opts.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" onClick={() => handleConfirmChoice(false)}>
                Batal
              </Button>
              <Button
                type="button"
                variant={confirmState.opts.variant || 'danger'}
                onClick={() => handleConfirmChoice(true)}
              >
                {confirmState.opts.confirmLabel || 'Ya, Lanjutkan'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

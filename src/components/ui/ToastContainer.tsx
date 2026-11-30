import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type { Locale } from '../../domain/types';

export type ToastType = 'success' | 'error';

export interface ToastOptions {
  message: string;
  type?: ToastType;
  title?: string;
  /** Auto-dismiss delay in ms. Defaults to 4500ms (success) / 6000ms (error). Set 0 to disable auto-dismiss. */
  durationMs?: number;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  durationMs: number;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
  locale?: Locale;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
  onPause,
  onResume,
  locale = 'en',
}) => {
  return (
    <div
      aria-label={locale === 'bn' ? 'বিজ্ঞপ্তি তালিকা' : 'Notifications'}
      data-testid="toast-viewport"
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] sm:w-full max-w-sm pointer-events-none"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {toasts.map((item) => {
          const isError = item.type === 'error';
          const defaultTitle = isError
            ? locale === 'bn'
              ? 'ত্রুটি'
              : 'Error'
            : locale === 'bn'
              ? 'সফল'
              : 'Success';

          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              role={isError ? 'alert' : 'status'}
              aria-live={isError ? 'assertive' : 'polite'}
              data-testid={`toast-${item.type}`}
              onMouseEnter={() => onPause?.(item.id)}
              onMouseLeave={() => onResume?.(item.id)}
              className={`pointer-events-auto relative overflow-hidden rounded-xl border bg-[var(--surface-elevated)]/95 backdrop-blur-md shadow-2xl px-4 py-3.5 text-[var(--text-primary)] ${
                isError
                  ? 'border-rose-500/45 shadow-rose-950/20'
                  : 'border-emerald-500/40 shadow-emerald-950/15'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 w-1 ${
                  isError ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
              />
              <div className="flex items-start gap-3 pl-1">
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                    isError
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  }`}
                >
                  {isError ? (
                    <AlertCircle className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p
                    className={`text-xs font-semibold uppercase tracking-wide ${
                      isError ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {item.title ?? defaultTitle}
                  </p>
                  <p className="text-sm leading-snug text-[var(--text-primary)] break-words">
                    {item.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDismiss(item.id)}
                  aria-label={locale === 'bn' ? 'বিজ্ঞপ্তি বন্ধ করুন' : 'Dismiss notification'}
                  className="shrink-0 rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

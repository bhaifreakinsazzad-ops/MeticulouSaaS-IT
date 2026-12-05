import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, ShieldCheck, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  tone?: 'primary' | 'warning' | 'danger';
  busy?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  minReasonLength?: number;
  initialReason?: string;
  onConfirm: (reason: string) => void | Promise<void>;
  onCancel: () => void;
  children?: React.ReactNode;
}

/**
 * Accessible confirmation dialog for irreversible financial/state actions.
 * Enforces keyboard Escape dismissal, Tab focus trapping inside modal, and
 * restores focus to the trigger element on close.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'primary',
  busy = false,
  requireReason = false,
  reasonLabel,
  reasonPlaceholder,
  minReasonLength = 4,
  initialReason = '',
  onConfirm,
  onCancel,
  children,
}) => {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [reason, setReason] = useState(initialReason);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason(initialReason);
      setLocalError(null);
      previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const timer = window.setTimeout(() => {
        const container = dialogRef.current;
        if (!container) return;
        const focusable = container.querySelector<HTMLElement>(
          'textarea, input, button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        focusable?.focus();
      }, 20);
      return () => window.clearTimeout(timer);
    }
    previousFocusRef.current?.focus();
    return undefined;
  }, [open, initialReason]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onCancel();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const confirmStyle =
    tone === 'danger' || tone === 'warning'
      ? 'text-white hover:opacity-90'
      : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white';
  const confirmBackground =
    tone === 'danger'
      ? { backgroundColor: 'var(--semantic-rose)' }
      : tone === 'warning'
        ? { backgroundColor: 'var(--semantic-amber)' }
        : undefined;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requireReason && reason.trim().length < minReasonLength) {
      setLocalError(
        reasonPlaceholder ||
          `Please provide a note of at least ${minReasonLength} characters.`,
      );
      return;
    }
    setLocalError(null);
    await onConfirm(reason.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      role="presentation"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-lg rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50">
          <div className="flex items-center gap-2.5">
            {tone === 'primary' ? (
              <ShieldCheck className="w-5 h-5 text-[var(--accent-gold)] shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle
                className="w-5 h-5 shrink-0"
                style={{ color: tone === 'danger' ? 'var(--semantic-rose)' : 'var(--semantic-amber)' }}
                aria-hidden="true"
              />
            )}
            <h2 id={titleId} className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={cancelLabel}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[var(--text-muted)] hover:border-[var(--border-hairline)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          <p id={descId} className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {description}
          </p>

          {children}

          {requireReason && (
            <div className="space-y-1.5">
              {reasonLabel && (
                <label className="block text-xs font-medium text-[var(--text-primary)]">
                  {reasonLabel}
                </label>
              )}
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (localError) setLocalError(null);
                }}
                placeholder={reasonPlaceholder}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              {localError && (
                <p className="text-xs" style={{ color: 'var(--semantic-rose)' }}>
                  {localError}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              disabled={busy}
              style={confirmBackground}
              className={`inline-flex items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 disabled:opacity-50 ${confirmStyle}`}
            >
              {busy ? '...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

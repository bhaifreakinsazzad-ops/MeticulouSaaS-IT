import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, FolderOpen, Lock, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const LoadingView: React.FC<{ label?: string }> = ({ label }) => {
  const { t } = useApp();
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-3xl my-12 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-8 text-center"
    >
      <div className="mx-auto mb-3 h-7 w-7 rounded-full border-2 border-[var(--accent-gold)] border-t-transparent animate-spin" />
      <p className="text-sm text-[var(--text-secondary)]">{label ?? t.common.loading}</p>
    </div>
  );
};

export const ErrorView: React.FC<{
  title?: string;
  message: string;
  code?: string;
  onRetry?: () => void;
  action?: React.ReactNode;
}> = ({ title, message, code, onRetry, action }) => {
  const { t, locale } = useApp();
  return (
    <div
      role="alert"
      style={{
        borderColor: 'var(--semantic-rose-border)',
        backgroundColor: 'var(--surface-elevated)',
      }}
      className="mx-auto max-w-3xl my-8 rounded-xl border p-6 space-y-3"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--semantic-rose)' }} aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {title ?? (locale === 'bn' ? 'একটি ত্রুটি ঘটেছে' : 'Action could not be completed')}
            {code ? <span className="ml-2 font-tabular text-xs text-[var(--text-muted)]">({code})</span> : null}
          </p>
          <p className="text-sm text-[var(--text-secondary)]">{message}</p>
        </div>
      </div>
      {(onRetry || action) && (
        <div className="flex flex-wrap items-center gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.common.retry}</span>
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
};

export const EmptyView: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-8 text-center space-y-3">
    <FolderOpen className="w-7 h-7 mx-auto text-[var(--text-muted)]" aria-hidden="true" />
    <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
    {description && <p className="text-sm text-[var(--text-secondary)] max-w-lg mx-auto">{description}</p>}
    {action && <div className="pt-2">{action}</div>}
  </div>
);

/**
 * Architectural zero-pill status chip using crisp square-edge geometry (rounded-[4px])
 * and high-contrast WCAG AA semantic CSS variables for both Ivory Light and Obsidian Dark modes.
 */
export const StatusLabel: React.FC<{
  tone: 'neutral' | 'gold' | 'blue' | 'emerald' | 'rose';
  label: string;
  icon?: 'lock' | 'check' | 'clock' | 'alert';
  bordered?: boolean;
}> = ({ tone, label, icon, bordered = false }) => {
  const toneStyles: Record<typeof tone, React.CSSProperties> = {
    neutral: {
      color: 'var(--text-secondary)',
      backgroundColor: bordered ? 'var(--surface-subtle)' : 'transparent',
      borderColor: bordered ? 'var(--border-hairline)' : 'transparent',
    },
    gold: {
      color: 'var(--accent-gold)',
      backgroundColor: bordered ? 'var(--semantic-amber-bg)' : 'transparent',
      borderColor: bordered ? 'var(--border-gold)' : 'transparent',
    },
    blue: {
      color: 'var(--semantic-blue)',
      backgroundColor: bordered ? 'var(--semantic-blue-bg)' : 'transparent',
      borderColor: bordered ? 'var(--semantic-blue-border)' : 'transparent',
    },
    emerald: {
      color: 'var(--semantic-emerald)',
      backgroundColor: bordered ? 'var(--semantic-emerald-bg)' : 'transparent',
      borderColor: bordered ? 'var(--semantic-emerald-border)' : 'transparent',
    },
    rose: {
      color: 'var(--semantic-rose)',
      backgroundColor: bordered ? 'var(--semantic-rose-bg)' : 'transparent',
      borderColor: bordered ? 'var(--semantic-rose-border)' : 'transparent',
    },
  };

  return (
    <span
      style={toneStyles[tone]}
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
        bordered ? 'rounded-[4px] border px-2 py-0.5' : ''
      }`}
    >
      {icon === 'lock' && <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {icon === 'check' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {icon === 'clock' && <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {icon === 'alert' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
};

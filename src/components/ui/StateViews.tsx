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
      <div className="mx-auto mb-3 h-7 w-7 rounded-full border-2 border-[#C6A66D] border-t-transparent animate-spin" />
      <p className="text-sm text-[var(--text-secondary)]">{label ?? t.common.loading}</p>
    </div>
  );
};

export const ErrorView: React.FC<{
  title?: string;
  message: string;
  code?: string;
  onRetry?: () => void;
}> = ({ title, message, code, onRetry }) => {
  const { t, locale } = useApp();
  return (
    <div
      role="alert"
      className="mx-auto max-w-3xl my-8 rounded-xl border border-rose-500/40 bg-[var(--surface-elevated)] p-6 space-y-3"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {title ?? (locale === 'bn' ? 'একটি ত্রুটি ঘটেছে' : 'Action could not be completed')}
            {code ? <span className="ml-2 font-tabular text-xs text-[var(--text-muted)]">({code})</span> : null}
          </p>
          <p className="text-sm text-[var(--text-secondary)]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C6A66D]"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t.common.retry}</span>
        </button>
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

export const StatusLabel: React.FC<{
  tone: 'neutral' | 'gold' | 'blue' | 'emerald' | 'rose';
  label: string;
  icon?: 'lock' | 'check' | 'clock' | 'alert';
}> = ({ tone, label, icon }) => {
  const colorMap: Record<typeof tone, string> = {
    neutral: 'text-[var(--text-secondary)]',
    gold: 'text-[#C6A66D]',
    blue: 'text-sky-400',
    emerald: 'text-emerald-400',
    rose: 'text-rose-400',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${colorMap[tone]}`}>
      {icon === 'lock' && <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {icon === 'check' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {icon === 'clock' && <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {icon === 'alert' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
};

import React from 'react';
import { useApp } from '../../context/AppContext';

export interface SkeletonProps {
  className?: string;
  variant?: 'text' | 'heading' | 'rect' | 'circle';
}

/**
 * Standardized, theme-aware Skeleton block using compositor-only shimmer
 * animation that automatically respects prefers-reduced-motion.
 */
export const Skeleton: React.FC<SkeletonProps> = ({ className = '', variant = 'rect' }) => {
  const baseVariantClass: Record<NonNullable<SkeletonProps['variant']>, string> = {
    text: 'h-3.5 rounded-md',
    heading: 'h-6 rounded-md',
    rect: 'rounded-lg',
    circle: 'rounded-full',
  };

  return <div aria-hidden="true" className={`msit-skeleton-shimmer ${baseVariantClass[variant]} ${className}`} />;
};

export type ConsoleSkeletonVariant =
  | 'workspace-overview'
  | 'admin-overview'
  | 'list'
  | 'table'
  | 'detail'
  | 'form';

export interface ConsoleSkeletonProps {
  variant?: ConsoleSkeletonVariant;
  rows?: number;
  label?: string;
  className?: string;
}

/**
 * Standardized layout-matched Skeleton loader for Workspace and Founder Admin
 * console views while asynchronous repository data is being fetched.
 */
export const ConsoleSkeleton: React.FC<ConsoleSkeletonProps> = ({
  variant = 'list',
  rows = 4,
  label,
  className = '',
}) => {
  const { t } = useApp();
  const rowCount = Math.max(1, rows);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`space-y-6 ${className}`}
    >
      <span className="sr-only">{label ?? t.common.loading}</span>

      {variant === 'workspace-overview' && (
        <>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-3">
            <Skeleton variant="text" className="w-36" />
            <Skeleton variant="heading" className="w-64 max-w-full h-8" />
            <Skeleton variant="text" className="w-96 max-w-full" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-2.5"
              >
                <Skeleton variant="text" className="w-24" />
                <Skeleton variant="heading" className="w-20 h-7" />
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <Skeleton variant="heading" className="w-32 h-5" />
              <Skeleton variant="text" className="w-16" />
            </div>
            <div className="space-y-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-2 flex-1 min-w-[180px]">
                    <Skeleton variant="text" className="w-28" />
                    <Skeleton variant="text" className="w-64 max-w-full h-4" />
                  </div>
                  <div className="flex items-center gap-3">
                    <Skeleton variant="text" className="w-20" />
                    <Skeleton variant="text" className="w-24" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {variant === 'admin-overview' && (
        <>
          <Skeleton variant="heading" className="w-56 h-8" />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-2.5"
              >
                <Skeleton variant="text" className="w-28" />
                <Skeleton variant="heading" className="w-32 h-6" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <Skeleton variant="heading" className="w-36 h-5" />
                  <Skeleton variant="text" className="w-24" />
                </div>
                <Skeleton variant="text" className="w-3/4" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === 'list' && (
        <div className="space-y-3">
          {Array.from({ length: rowCount }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="space-y-2 flex-1 min-w-[200px]">
                <Skeleton variant="text" className="w-36" />
                <Skeleton variant="heading" className="w-72 max-w-full h-5" />
                <Skeleton variant="text" className="w-44" />
              </div>
              <div className="space-y-2 flex flex-col items-end">
                <Skeleton variant="text" className="w-24 h-4" />
                <Skeleton variant="text" className="w-20" />
              </div>
            </div>
          ))}
        </div>
      )}

      {variant === 'table' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] divide-y divide-[var(--border-hairline)]">
          {Array.from({ length: rowCount }).map((_, idx) => (
            <div key={idx} className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Skeleton variant="text" className="w-20 shrink-0" />
                <Skeleton variant="text" className="w-64 max-w-full" />
              </div>
              <Skeleton variant="text" className="w-24 shrink-0" />
            </div>
          ))}
        </div>
      )}

      {variant === 'detail' && (
        <>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-2">
                <Skeleton variant="text" className="w-28" />
                <Skeleton variant="heading" className="w-56 h-7" />
              </div>
              <Skeleton variant="text" className="w-28 h-5" />
            </div>
            <Skeleton variant="text" className="w-4/5" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-[var(--border-hairline)]">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="space-y-2">
                  <Skeleton variant="text" className="w-16" />
                  <Skeleton variant="text" className="w-24 h-4" />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-3"
              >
                <Skeleton variant="heading" className="w-40 h-5" />
                <Skeleton variant="rect" className="w-full h-16" />
                <Skeleton variant="rect" className="w-full h-16" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === 'form' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-5">
          <div className="space-y-2">
            <Skeleton variant="heading" className="w-48 h-7" />
            <Skeleton variant="text" className="w-72 max-w-full" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Skeleton variant="text" className="w-24" />
              <Skeleton variant="rect" className="w-full h-10" />
            </div>
            <div className="space-y-2">
              <Skeleton variant="text" className="w-24" />
              <Skeleton variant="rect" className="w-full h-10" />
            </div>
          </div>
          <div className="space-y-2">
            <Skeleton variant="text" className="w-32" />
            <Skeleton variant="rect" className="w-full h-24" />
          </div>
          <Skeleton variant="rect" className="w-32 h-9" />
        </div>
      )}
    </div>
  );
};

export default Skeleton;

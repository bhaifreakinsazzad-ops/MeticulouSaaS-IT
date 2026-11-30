import React from 'react';
import { useResultMotion } from '../motion/useResultMotion';
import { Check } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink } from '../../router';

export interface CommerceStepperProps {
  currentStep: 1 | 2 | 3;
  orderId?: string;
}

export const CommerceStepper: React.FC<CommerceStepperProps> = ({ currentStep, orderId }) => {
  const { locale } = useApp();

  const stepsRef = useResultMotion<HTMLOListElement>(String(currentStep));
  const steps: Array<{
    step: 1 | 2 | 3;
    num: string;
    label: string;
    to?: string;
  }> = [
    {
      step: 1,
      num: '01',
      label: locale === 'bn' ? 'কার্ট ও স্কোপ' : 'Cart & Scope',
      to: currentStep > 1 && currentStep < 3 ? '/cart' : undefined,
    },
    {
      step: 2,
      num: '02',
      label: locale === 'bn' ? 'চেকআউট ও নীতিমালা' : 'Checkout & Terms',
      to: currentStep === 2 ? '/checkout' : undefined,
    },
    {
      step: 3,
      num: '03',
      label: locale === 'bn' ? 'ম্যানুয়াল পেমেন্ট ও প্রমাণ' : 'Payment & Proof',
      to: orderId ? `/checkout/${orderId}` : undefined,
    },
  ];

  return (
    <nav
      aria-label={locale === 'bn' ? 'বাণিজ্যিক ধাপসমূহ' : 'Commerce Checkout Progress'}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 sm:p-4"
    >
      <ol ref={stepsRef} className="grid grid-cols-3 gap-2 sm:gap-4">
        {steps.map((item) => {
          const isCompleted = item.step < currentStep;
          const isCurrent = item.step === currentStep;
          const content = (
            <div
              className={`flex h-full flex-col sm:flex-row items-start sm:items-center gap-1.5 sm:gap-2.5 rounded-lg border px-2.5 py-2 transition-colors ${
                isCurrent
                  ? 'border-[var(--border-gold-strong)] bg-[var(--surface-subtle)]'
                  : isCompleted
                    ? 'border-[var(--semantic-emerald-border)] bg-[var(--semantic-emerald-bg)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)]/70 opacity-75'
              }`}
            >
              <span
                style={
                  isCompleted
                    ? {
                        backgroundColor: 'var(--semantic-emerald)',
                        color: '#FFFFFF',
                      }
                    : isCurrent
                      ? {
                          backgroundColor: 'var(--accent-primary)',
                          color: 'var(--accent-primary-text)',
                        }
                      : undefined
                }
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] font-tabular text-[11px] font-semibold ${
                  !isCompleted && !isCurrent
                    ? 'bg-[var(--surface-subtle)] text-[var(--text-muted)]'
                    : ''
                }`}
              >
                {isCompleted ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : item.num}
              </span>
              <span
                className={`text-xs font-medium leading-snug break-words ${
                  isCurrent
                    ? 'text-[var(--text-primary)] font-semibold'
                    : isCompleted
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                }`}
              >
                {item.label}
              </span>
            </div>
          );

          return (
            <li key={item.step} aria-current={isCurrent ? 'step' : undefined}>
              {item.to && isCompleted ? (
                <AppLink to={item.to} className="block hover:opacity-90">
                  {content}
                </AppLink>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

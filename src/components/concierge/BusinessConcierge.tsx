import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Bot, MessageSquare, Send, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { answerConciergeQuery, type ConciergeCitation } from '../../domain/concierge';
import { AppLink, useRouter } from '../../router';

interface ConciergeTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: ConciergeCitation[];
  escalateRecommended?: boolean;
}

const STARTER_PROMPTS = [
  {
    id: 'w03',
    en: 'Launch storefront (W03)',
    bn: 'স্টোরফ্রন্ট লঞ্চ (W03)',
    queryEn: 'W03 ecommerce storefront',
    queryBn: 'W03 ই-কমার্স স্টোরফ্রন্ট',
  },
  {
    id: 'zdb',
    en: 'Zero Double-Billing rules',
    bn: 'Zero Double-Billing নিয়ম',
    queryEn: 'How does Zero Double-Billing work?',
    queryBn: 'Zero Double-Billing কিভাবে কাজ করে?',
  },
  {
    id: 'pricing',
    en: 'Current pricing status',
    bn: 'বর্তমান মূল্য অবস্থা',
    queryEn: 'What is the current price status?',
    queryBn: 'বর্তমান দাম ও রেট স্ট্যাটাস কী?',
  },
  {
    id: 'payment',
    en: 'Manual payment verification',
    bn: 'ম্যানুয়াল পেমেন্ট যাচাই',
    queryEn: 'How does manual bKash Nagad payment verification work?',
    queryBn: 'ম্যানুয়াল বিকাশ নগদ পেমেন্ট যাচাই কিভাবে হয়?',
  },
] as const;

export const BusinessConcierge: React.FC = () => {
  const { catalog, locale } = useApp();
  const { pathname } = useRouter();
  const cleanPath = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [turns, setTurns] = useState<ConciergeTurn[]>([]);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(focusTimer);
    };
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, open]);

  // Keep Founder Admin Console uncluttered
  if (cleanPath.startsWith('/admin')) {
    return null;
  }

  const submitQuery = (raw: string) => {
    const query = raw.trim();
    if (!query) return;
    const reply = answerConciergeQuery(query, catalog, locale);
    const nowId = `${Date.now().toString(36)}-${turns.length + 1}`;
    setTurns((prev) => [
      ...prev,
      { id: `u-${nowId}`, role: 'user', text: query },
      {
        id: `a-${nowId}`,
        role: 'assistant',
        text: locale === 'bn' ? reply.answer_bn : reply.answer_en,
        citations: reply.citations,
        escalateRecommended: reply.escalateRecommended,
      },
    ]);
    setInputValue('');
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuery(inputValue);
  };

  const hasMobileActionBar = cleanPath.startsWith('/services/') && cleanPath !== '/services';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="business-concierge-trigger"
        aria-expanded={open}
        aria-controls="msit-concierge-panel"
        aria-label={locale === 'bn' ? 'বিজনেস কনসিয়ার্জ খুলুন' : 'Open Business Concierge'}
        onClick={() => setOpen((v) => !v)}
        className={`fixed ${hasMobileActionBar ? 'bottom-20' : 'bottom-4'} lg:bottom-5 right-4 z-40 inline-flex h-11 w-11 sm:h-auto sm:w-auto items-center justify-center gap-2 rounded-full sm:rounded-lg border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] sm:px-3.5 sm:py-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-lg hover:border-[var(--accent-primary)] transition-colors`}
      >
        <Bot className="w-4 h-4 text-[var(--accent-gold)] shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{locale === 'bn' ? 'ক্যাটালগ কনসিয়ার্জ' : 'Catalog Concierge'}</span>
      </button>

      {open && (
        <section
          id="msit-concierge-panel"
          data-testid="business-concierge-panel"
          role="dialog"
          aria-modal="false"
          aria-label={locale === 'bn' ? 'MeticulouSaaS IT বিজনেস কনসিয়ার্জ' : 'MeticulouSaaS IT Business Concierge'}
          className={`fixed ${hasMobileActionBar ? 'bottom-32' : 'bottom-16'} lg:bottom-16 right-4 z-50 w-[min(calc(100vw-2rem),26rem)] max-h-[min(72vh,34rem)] flex flex-col rounded-xl border border-[var(--border-gold-strong)] bg-[var(--surface-elevated)] shadow-2xl overflow-hidden`}
        >
          <header className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-[var(--accent-gold)] shrink-0" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                  {locale === 'bn' ? 'এআই বিজনেস কনসিয়ার্জ' : 'AI Business Concierge'}
                </h2>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {locale === 'bn'
                  ? 'নিরাপদ ক্যাটালগ গাইড · শুধুমাত্র পঠনযোগ্য'
                  : 'Deterministic Catalog Guide · Read-only guidance'}
              </p>
            </div>
            <button
              type="button"
              data-testid="business-concierge-close"
              aria-label={locale === 'bn' ? 'কনসিয়ার্জ বন্ধ করুন' : 'Close concierge'}
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              className="rounded-[4px] border border-[var(--border-hairline)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-gold)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-gold)]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {locale === 'bn'
                    ? 'ক্যাটালগ ভিত্তিক নির্ভুল উত্তর'
                    : 'Canonical Catalog & Policy Grounded'}
                </span>
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {locale === 'bn'
                  ? 'সেবা পরিবার (W03, A01, D01), Zero Double-Billing, কোটেশন বা ম্যানুয়াল পেমেন্ট যাচাই সম্পর্কে জিজ্ঞাসা করুন। ফাউন্ডার নিজেই চূড়ান্ত মূল্য ও পেমেন্ট অনুমোদন করেন।'
                  : 'Ask about service codes (W03, A01, D01), Zero Double-Billing, scoped quotes, or manual payment review. Commercial approvals stay founder-controlled.'}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`concierge-starter-${item.id}`}
                  onClick={() => submitQuery(locale === 'bn' ? item.queryBn : item.queryEn)}
                  className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] text-left"
                >
                  {locale === 'bn' ? item.bn : item.en}
                </button>
              ))}
            </div>

            {turns.map((turn) => (
              <div
                key={turn.id}
                data-testid={`concierge-turn-${turn.role}`}
                className={`rounded-lg border p-3 space-y-2 ${
                  turn.role === 'user'
                    ? 'ml-6 border-[var(--semantic-blue-border)] bg-[var(--semantic-blue-bg)] text-[var(--text-primary)]'
                    : 'mr-4 border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                <p className="leading-relaxed text-[var(--text-primary)]">{turn.text}</p>
                {turn.citations && turn.citations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {turn.citations.map((cit) => (
                      <AppLink
                        key={`${turn.id}-${cit.code}-${cit.route}`}
                        to={cit.route}
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--accent-gold)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                      >
                        <span>{locale === 'bn' ? cit.label_bn : cit.label_en}</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </AppLink>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleFormSubmit}
            className="border-t border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 space-y-2"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                data-testid="concierge-input"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={
                  locale === 'bn'
                    ? 'সেবা কোড বা প্রশ্ন লিখুন (যেমন: W03, quote, billing)...'
                    : 'Ask about services, bundles, quotes, or verification...'
                }
                className="flex-1 min-w-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="submit"
                data-testid="concierge-submit"
                aria-label={locale === 'bn' ? 'প্রশ্ন পাঠান' : 'Send question'}
                className="inline-flex items-center justify-center rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-3 py-2 text-xs font-medium text-white shrink-0"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <AppLink
                to="/quotes/new"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] hover:underline"
              >
                <MessageSquare className="w-3 h-3" aria-hidden="true" />
                <span>{locale === 'bn' ? 'কোটেশন ডেস্ক' : 'Scoped Quote Desk'}</span>
              </AppLink>
              <AppLink
                to="/app/support"
                onClick={() => setOpen(false)}
                className="hover:text-[var(--text-primary)] hover:underline"
              >
                {locale === 'bn' ? 'মানব সাপোর্ট' : 'Human Support'}
              </AppLink>
            </div>
          </form>
        </section>
      )}
    </>
  );
};

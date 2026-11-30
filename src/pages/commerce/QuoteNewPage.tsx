import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor, formatDhakaTime } from '../../domain/pricing';
import type { QuoteRecord } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView, StatusLabel } from '../../components/ui/StateViews';

export const QuoteNewPage: React.FC = () => {
  const { cart, session, repo, locale, t, clearCart, isOnline } = useApp();
  const { navigate } = useRouter();
  const [briefNotes, setBriefNotes] = useState('');
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadQuotes = async () => {
    setLoading(true);
    const res = await repo.listQuotes();
    if (res.data) setQuotes(res.data);
    setLoading(false);
  };

  useEffect(() => {
    if (session) {
      loadQuotes();
    } else {
      setLoading(false);
    }
  }, [session]);

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!session) {
      navigate('/login?redirect=/quotes/new');
      return;
    }
    if (cart.length === 0) {
      setErrorMsg(locale === 'bn' ? 'কার্টে অন্তত একটি সেবা যোগ করুন।' : 'Add at least one service item before submitting a quote.');
      return;
    }
    setSubmitting(true);
    const res = await repo.requestQuote(cart, briefNotes || 'Scoped quote inquiry submitted from storefront.');
    setSubmitting(false);
    if (res.error) {
      setErrorMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
      return;
    }
    clearCart();
    setBriefNotes('');
    await loadQuotes();
  };

  const handleAcceptOffer = async (quoteId: string) => {
    setErrorMsg(null);
    const res = await repo.acceptQuote(quoteId);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message ?? 'Could not accept quote.');
      return;
    }
    navigate(`/checkout/${res.data.id}`);
  };

  return (
    <PageTransition className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">{t.cart.submitQuote}</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {locale === 'bn'
            ? 'খসড়া বা প্রারম্ভিক (from/quote) সেবাসমূহের জন্য নির্ধারিত স্কোপ কোটেশন অনুরোধ করুন এবং ফাউন্ডারের দেওয়া অফার গ্রহণ করুন।'
            : 'Request a bounded quote for draft or starting-from services, and accept offered quotes into awaiting-payment orders.'}
        </p>
      </div>

      {!session && (
        <div className="rounded-xl border border-[#C6A66D]/40 bg-[var(--surface-elevated)] p-6 space-y-3">
          <p className="text-sm font-medium text-[var(--text-primary)]">{t.checkout.signInRequiredTitle}</p>
          <p className="text-xs text-[var(--text-secondary)]">{t.checkout.signInRequiredDesc}</p>
          <AppLink
            to="/login?redirect=/quotes/new"
            className="inline-flex rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white"
          >
            {t.checkout.goToLogin}
          </AppLink>
        </div>
      )}

      {errorMsg && <ErrorView message={errorMsg} />}

      {session && (
        <form
          onSubmit={handleSubmitQuote}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{locale === 'bn' ? `কার্টে আইটেম: ${cart.length}` : `Cart items included: ${cart.length}`}</span>
            <AppLink to="/services" className="text-[#2459E0] hover:underline">
              {t.cart.browseServices}
            </AppLink>
          </div>
          <div>
            <label htmlFor="quote-brief" className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">
              {t.checkout.briefLabel}
            </label>
            <textarea
              id="quote-brief"
              rows={4}
              value={briefNotes}
              onChange={(e) => setBriefNotes(e.target.value)}
              placeholder={t.checkout.briefPlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !isOnline || cart.length === 0}
            className="rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD] disabled:opacity-50"
          >
            {t.cart.submitQuote}
          </button>
        </form>
      )}

      {loading ? (
        <LoadingView />
      ) : (
        session && (
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? 'আপনার কোটেশনসমূহ' : 'Your Quotes'} ({quotes.length})
            </h2>
            <div className="space-y-3">
              {quotes.map((qt) => (
                <div
                  key={qt.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-tabular font-semibold text-[#C6A66D]">{qt.quote_code}</span>
                      <StatusLabel
                        tone={qt.state === 'OFFERED' ? 'gold' : qt.state === 'ACCEPTED' ? 'emerald' : 'neutral'}
                        label={t.quoteStates[qt.state]}
                      />
                    </div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">{qt.brief_notes}</p>
                    {qt.offer_notes && <p className="text-xs text-[var(--text-secondary)]">{qt.offer_notes}</p>}
                    <p className="text-xs font-tabular text-[var(--text-muted)]">
                      {locale === 'bn' ? 'মেয়াদ:' : 'Expires:'} {formatDhakaTime(qt.expires_at_utc, locale)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-tabular text-sm font-semibold text-[var(--text-primary)]">
                      {formatBDTMinor(qt.offered_amount_minor, locale)}
                    </span>
                    {qt.state === 'OFFERED' && (
                      <button
                        type="button"
                        onClick={() => handleAcceptOffer(qt.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2459E0] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D49BD]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{locale === 'bn' ? 'অফার গ্রহণ ও পেমেন্ট' : 'Accept & Checkout'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )
      )}
    </PageTransition>
  );
};

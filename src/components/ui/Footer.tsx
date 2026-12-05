import React, { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  getAnalyticsConsent,
  resetConsentAndClearData,
  setAnalyticsConsent,
} from '../../domain/analytics';
import { AppLink } from '../../router';
import { OfficialLogoTile } from '../brand/OfficialLogoTile';

export const Footer: React.FC = () => {
  const { t, locale, isDemoMode, backendConfigured, contentSettings, session } = useApp();
  const [analyticsEnabled, setAnalyticsEnabled] = useState<boolean>(() => getAnalyticsConsent());

  const handleToggleAnalytics = () => {
    if (analyticsEnabled) {
      resetConsentAndClearData();
      setAnalyticsEnabled(false);
    } else {
      setAnalyticsConsent(true);
      setAnalyticsEnabled(true);
    }
  };

  const contactEnabled = Boolean(contentSettings?.public_contact_enabled);
  const publicEmail =
    contactEnabled && contentSettings?.public_contact_email
      ? contentSettings.public_contact_email
      : null;
  const publicWhatsappUrl =
    contactEnabled &&
    contentSettings?.public_contact_whatsapp_url &&
    /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(contentSettings.public_contact_whatsapp_url)
      ? contentSettings.public_contact_whatsapp_url
      : null;
  const publicHours = contactEnabled && contentSettings?.public_contact_hours ? contentSettings.public_contact_hours : null;

  return (
    <footer className="border-t border-[var(--border-hairline)] bg-[var(--surface-elevated)] mt-20">
      <div className="gold-rule" />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-5 space-y-4">
          <div className="flex items-center gap-4">
            <OfficialLogoTile sizeClassName="w-16 shrink-0" />
            <div className="space-y-1 min-w-0">
              <p className="font-display text-lg font-semibold text-[var(--text-primary)]">{t.brandName}</p>
              <p className="text-xs font-medium text-[var(--accent-gold)]">{t.tagline}</p>
              <p className="text-xs text-[var(--text-muted)]">{t.signature}</p>
            </div>
          </div>
          <p className="text-sm text-[var(--text-secondary)] max-w-md leading-relaxed">{t.promise}</p>
          <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2 text-xs text-[var(--text-muted)]">
            <p className="leading-relaxed">
              {isDemoMode
                ? locale === 'bn'
                  ? 'স্থিতি: FRONTEND DEMO / BACKEND INTEGRATION PENDING। যাচাইকৃত আইনগত ঠিকানা ও সরাসরি চ্যানেল ফাউন্ডার-নিয়ন্ত্রিত প্রোডাকশন সেটিংস থেকে চালু হয়।'
                  : 'Release status: FRONTEND DEMO / BACKEND INTEGRATION PENDING. Direct commercial contact channels are governed by founder content settings.'
                : backendConfigured
                  ? locale === 'bn'
                    ? 'স্থিতি: স্টেজিং প্রোডাকশন সংযুক্ত — সকল মূল্য, অর্ডার ও রসিদ সার্ভার দ্বারা নিয়ন্ত্রিত।'
                    : 'Environment: Staging/Production Adapter active — all prices, orders, and receipts are server-authoritative.'
                  : locale === 'bn'
                    ? 'স্থিতি: প্রোডাকশন ব্যাকএন্ড কনফিগারেশন অপেক্ষমাণ — পাবলিক ক্যাটালগ প্রদর্শন চালু।'
                    : 'Environment: Production backend pending environment configuration — public catalog discovery active.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-tabular text-[var(--text-secondary)]">
              {publicEmail && (
                <>
                  <a href={`mailto:${publicEmail}`} className="hover:text-[var(--accent-gold)] underline-offset-4 hover:underline">
                    {publicEmail}
                  </a>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {publicWhatsappUrl && (
                <>
                  <a
                    href={publicWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[var(--accent-gold)] underline-offset-4 hover:underline"
                  >
                    <span>WhatsApp</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </a>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <AppLink to="/quotes/new" className="hover:text-[var(--accent-gold)] underline-offset-4 hover:underline">
                {locale === 'bn' ? 'স্কোপড কোটেশন ডেস্ক' : 'Scoped Quote Desk'}
              </AppLink>
              <span aria-hidden="true">·</span>
              <AppLink to="/app/support" className="hover:text-[var(--accent-gold)] underline-offset-4 hover:underline">
                {locale === 'bn' ? 'ওয়ার্কস্পেস সাপোর্ট' : 'Workspace Support'}
              </AppLink>
            </div>
            {publicHours && (
              <p className="text-[11px] font-tabular text-[var(--text-muted)]">
                {locale === 'bn' ? 'অফিস সময়:' : 'Operating hours:'} {publicHours}
              </p>
            )}
          </div>
        </div>

        <div className="md:col-span-3 space-y-3 text-sm">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
            {locale === 'bn' ? 'পাবলিক মার্কেটপ্লেস' : 'Public Marketplace'}
          </p>
          <ul className="space-y-2.5 text-[var(--text-secondary)]">
            <li>
              <AppLink to="/services" className="hover:text-[var(--text-primary)] transition-colors inline-flex items-center gap-1">
                <span>{t.nav.services} (39)</span>
              </AppLink>
            </li>
            <li>
              <AppLink to="/solutions" className="hover:text-[var(--text-primary)] transition-colors inline-flex items-center gap-1">
                <span>{t.nav.solutions} (14)</span>
              </AppLink>
            </li>
            <li>
              <AppLink to="/plans" className="hover:text-[var(--text-primary)] transition-colors inline-flex items-center gap-1">
                <span>{t.nav.plans} (9 / 10)</span>
              </AppLink>
            </li>
            <li>
              <AppLink to="/search" className="hover:text-[var(--text-primary)] transition-colors inline-flex items-center gap-1">
                <span>{t.nav.search}</span>
              </AppLink>
            </li>
            <li>
              <AppLink to="/preview/launchsite" className="hover:text-[var(--accent-gold)] transition-colors inline-flex items-center gap-1">
                <span>{t.nav.preview} — LaunchSite</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </AppLink>
            </li>
          </ul>
        </div>

        <div className="md:col-span-4 space-y-3 text-sm">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
            {locale === 'bn' ? 'অ্যাকাউন্ট ও কনসোল' : 'Workspace & Governance'}
          </p>
          <ul className="space-y-2.5 text-[var(--text-secondary)]">
            <li>
              <AppLink to="/cart" className="hover:text-[var(--text-primary)] transition-colors">
                {t.nav.cart}
              </AppLink>
            </li>
            <li>
              <AppLink to="/quotes/new" className="hover:text-[var(--text-primary)] transition-colors">
                {t.cart.submitQuote}
              </AppLink>
            </li>
            <li>
              <AppLink to="/login" className="hover:text-[var(--text-primary)] transition-colors">
                {t.nav.signIn}
              </AppLink>
            </li>
            <li>
              <AppLink to="/app" className="hover:text-[var(--text-primary)] transition-colors">
                {t.nav.workspace}
              </AppLink>
            </li>
            {session?.role === 'FOUNDER_ADMIN' ? (
              <li>
                <AppLink to="/admin" className="hover:text-[var(--text-primary)] transition-colors">
                  {t.nav.admin}
                </AppLink>
              </li>
            ) : (
              <li>
                <AppLink to="/app/support" className="hover:text-[var(--text-primary)] transition-colors">
                  {t.workspace.support}
                </AppLink>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-[var(--border-hairline)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-4 pb-16 sm:pb-4 lg:pr-48 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
          <span>
            © {new Date().getFullYear()} {t.brandName}. {t.marketStrategy}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="analytics-consent-toggle"
              aria-pressed={analyticsEnabled}
              onClick={handleToggleAnalytics}
              className="rounded border border-[var(--border-hairline)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-gold)] hover:text-[var(--text-primary)] transition-colors"
            >
              {locale === 'bn'
                ? analyticsEnabled
                  ? 'সেশন অ্যানালিটিক্স: চালু (বন্ধ ও মুছুন)'
                  : 'সেশন অ্যানালিটিক্স: বন্ধ (অপ্ট-ইন)'
                : analyticsEnabled
                  ? 'Session Analytics: On (Opt out & clear)'
                  : 'Session Analytics: Off (Opt in)'}
            </button>
            <span className="font-tabular tracking-wide">
              {isDemoMode
                ? 'DEMO-ADAPTER · NO REAL PAYMENTS'
                : backendConfigured
                  ? 'SUPABASE BACKEND ADAPTER'
                  : 'BACKEND UNCONFIGURED · FAIL-CLOSED'}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};

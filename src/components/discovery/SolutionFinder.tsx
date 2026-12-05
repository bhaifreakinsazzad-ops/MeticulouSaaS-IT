import React, { useEffect, useMemo, useState } from 'react';
import { useResultMotion } from '../motion/useResultMotion';
import { ArrowRight, Compass, Layers, PackageCheck, RotateCcw, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { buildQuoteContextUrl } from '../../domain/commercialContext';
import {
  recommendCanonicalSolutions,
  type FinderBudgetBand,
  type FinderComplexity,
  type FinderEngagementMode,
  type FinderObjective,
  type FinderTimeline,
} from '../../domain/solutionFinder';
import { AppLink } from '../../router';
import { StatusLabel } from '../ui/StateViews';

const OBJECTIVES: Array<{ id: FinderObjective; en: string; bn: string }> = [
  { id: 'LAUNCH_PRESENCE', en: 'Launch Website / Presence', bn: 'ওয়েবসাইট / লঞ্চ উপস্থিতি' },
  { id: 'SCALE_COMMERCE', en: 'E-Commerce / SaaS Product', bn: 'ই-কমার্স / SaaS প্রোডাক্ট' },
  { id: 'AUTOMATE_AI', en: 'AI & Workflow Automation', bn: 'এআই ও ওয়ার্কফ্লো অটোমেশন' },
  { id: 'BRAND_CREATIVE', en: 'Branding & Creative', bn: 'ব্র্যান্ডিং ও ক্রিয়েটিভ' },
  { id: 'GROWTH_MARKETING', en: 'Marketing & Growth', bn: 'মার্কেটিং ও গ্রোথ' },
  { id: 'STRATEGY_INTEL', en: 'Business Strategy & Audits', bn: 'ব্যবসায়িক কৌশল ও অডিট' },
  { id: 'DOCS_PITCH', en: 'Pitch Decks & Documentation', bn: 'পিচ ডেক ও ডকুমেন্টেশন' },
];

export const SolutionFinder: React.FC = () => {
  const { catalog, locale, t } = useApp();
  const [objective, setObjective] = useState<FinderObjective>('LAUNCH_PRESENCE');
  const [engagementMode, setEngagementMode] = useState<FinderEngagementMode>('EITHER');
  const [complexity, setComplexity] = useState<FinderComplexity>('STANDARD');
  const [budgetBand, setBudgetBand] = useState<FinderBudgetBand>('ANY');
  const [timeline, setTimeline] = useState<FinderTimeline>('ANY');
  const [showOptionalFilters, setShowOptionalFilters] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  const resultsRef = useResultMotion<HTMLDivElement>(
    [objective, engagementMode, complexity, budgetBand, timeline].join('/'),
  );
  const result = useMemo(
    () =>
      recommendCanonicalSolutions(catalog, {
        objective,
        engagementMode,
        complexity,
        budgetBand,
        timeline,
      }),
    [catalog, objective, engagementMode, complexity, budgetBand, timeline],
  );

  useEffect(() => {
    if (!hasInteracted || !catalog) return;
    trackConversionEvent('discovery_completed', {
      locale,
      flowKey: `${objective}:${engagementMode}:${complexity}:${budgetBand}:${timeline}`,
      props: {
        objective,
        engagement_mode: engagementMode,
        complexity,
        matched_services: result.services.length,
      },
    });
    trackConversionEvent('recommendation_viewed', {
      locale,
      flowKey: result.services.map((s) => s.id).join(','),
      props: {
        primary_service_id: result.services[0]?.id ?? 'NONE',
        quote_fallback: result.recommendQuoteFallback,
      },
    });
  }, [hasInteracted, catalog, objective, engagementMode, complexity, budgetBand, timeline, locale, result]);

  const markDiscoveryStart = (nextObjective: FinderObjective) => {
    if (!hasInteracted) {
      trackConversionEvent('discovery_started', {
        locale,
        flowKey: 'solution-finder-session',
        props: { objective: nextObjective },
      });
      setHasInteracted(true);
    }
  };

  const primaryService = result.services[0];
  const quoteHref = useMemo(
    () =>
      buildQuoteContextUrl(
        {
          objective,
          mode: engagementMode,
          complexity,
          budget: budgetBand,
          timeline,
          service: primaryService?.id,
        },
        '/quotes/new',
      ),
    [objective, engagementMode, complexity, budgetBand, timeline, primaryService],
  );

  const resetFinder = () => {
    setObjective('LAUNCH_PRESENCE');
    setEngagementMode('EITHER');
    setComplexity('STANDARD');
    setBudgetBand('ANY');
    setTimeline('ANY');
    setHasInteracted(false);
  };

  const fitNotes = locale === 'bn' ? result.fitNotes_bn : result.fitNotes_en;

  const formatAvailabilityLabel = (availability: 'UNAPPROVED' | 'PILOT_GATE' | 'ACTIVE') => {
    if (availability === 'ACTIVE') return locale === 'bn' ? 'অর্ডারযোগ্য' : 'Ready to Order';
    if (availability === 'PILOT_GATE') return t.marketplace.pilotNotice;
    return t.marketplace.draftNotice;
  };

  return (
    <section
      id="solution-finder"
      tabIndex={-1}
      aria-label={locale === 'bn' ? 'ইন্টেলিজেন্ট সলিউশন ফাইন্ডার' : 'Intelligent Solution Finder'}
      className="scroll-mt-20 finder-panel rounded-2xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 sm:p-8 space-y-6 focus:outline-none"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
            <Compass className="w-4 h-4" aria-hidden="true" />
            <span>{locale === 'bn' ? 'সলিউশন ফাইন্ডার' : 'Solution Finder'}</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'আপনার প্রয়োজন অনুযায়ী সঠিক সেবা খুঁজুন' : 'What would you like to build?'}
          </h2>
        </div>
        <button
          type="button"
          onClick={resetFinder}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--border-gold-strong)]"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{locale === 'bn' ? 'রিসেট' : 'Restart'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {locale === 'bn' ? '১. মূল লক্ষ্য নির্বাচন করুন' : '1. Business Objective'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {OBJECTIVES.map((obj) => (
                <button
                  key={obj.id}
                  type="button"
                  aria-pressed={objective === obj.id}
                  onClick={() => {
                    markDiscoveryStart(obj.id);
                    setObjective(obj.id);
                  }}
                  style={
                    objective === obj.id
                      ? {
                          borderColor: 'var(--border-gold-strong)',
                          backgroundColor: 'var(--semantic-amber-bg)',
                        }
                      : undefined
                  }
                  className={`finder-choice rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                    objective === obj.id
                      ? 'text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-gold)]'
                  }`}
                >
                  {locale === 'bn' ? obj.bn : obj.en}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="finder-engagement" className="block text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? '২. কাজের ধরন' : '2. Engagement'}
              </label>
              <select
                id="finder-engagement"
                value={engagementMode}
                onChange={(e) => {
                  markDiscoveryStart(objective);
                  setEngagementMode(e.target.value as FinderEngagementMode);
                }}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2 text-[var(--text-primary)]"
              >
                <option value="EITHER">{locale === 'bn' ? 'যেকোনো' : 'One-Time or Managed'}</option>
                <option value="ONE_TIME">{locale === 'bn' ? 'এককালীন প্রজেক্ট' : 'One-Time Project'}</option>
                <option value="MANAGED">{locale === 'bn' ? 'ম্যানেজড রিটেইনার' : 'Managed Retainer'}</option>
              </select>
            </div>
            <div>
              <label htmlFor="finder-complexity" className="block text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? '৩. স্কোপ মাত্রা' : '3. Scope Level'}
              </label>
              <select
                id="finder-complexity"
                value={complexity}
                onChange={(e) => {
                  markDiscoveryStart(objective);
                  setComplexity(e.target.value as FinderComplexity);
                }}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2 text-[var(--text-primary)]"
              >
                <option value="STARTER">{locale === 'bn' ? 'স্টার্টার' : 'Starter'}</option>
                <option value="STANDARD">{locale === 'bn' ? 'স্ট্যান্ডার্ড' : 'Standard'}</option>
                <option value="ENTERPRISE">{locale === 'bn' ? 'এন্টারপ্রাইজ / কাস্টম' : 'Enterprise / Custom'}</option>
              </select>
            </div>
          </div>

          {/* Progressive Mobile Disclosure for Optional Steps 4 & 5 */}
          <div className="pt-1 border-t border-[var(--border-hairline)] space-y-2.5">
            <button
              type="button"
              onClick={() => setShowOptionalFilters((v) => !v)}
              aria-expanded={showOptionalFilters}
              className="sm:hidden w-full flex items-center justify-between text-xs font-medium text-[var(--accent-gold)] py-1"
            >
              <span>
                {locale === 'bn'
                  ? 'বাজেট ও সময়সীমা যোগ করুন (ঐচ্ছিক)'
                  : 'Refine budget & timeline (optional)'}
              </span>
              <span>{showOptionalFilters ? '−' : '+'}</span>
            </button>

            <div className={`${showOptionalFilters ? 'grid' : 'hidden sm:grid'} grid-cols-2 gap-3 text-xs`}>
              <div>
                <label htmlFor="finder-budget" className="block text-[var(--text-muted)] mb-1">
                  {locale === 'bn' ? '৪. বাজেট অগ্রাধিকার (ঐচ্ছিক)' : '4. Budget Fit (Optional)'}
                </label>
                <select
                  id="finder-budget"
                  value={budgetBand}
                  onChange={(e) => {
                    markDiscoveryStart(objective);
                    setBudgetBand(e.target.value as FinderBudgetBand);
                  }}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="ANY">{locale === 'bn' ? 'নিশ্চিত নই / এড়িয়ে যান' : 'Not sure / Skip'}</option>
                  <option value="LEAN">{locale === 'bn' ? 'সাশ্রয়ী স্টার্টার স্কোপ' : 'Lean / Starter Focus'}</option>
                  <option value="GROWTH">{locale === 'bn' ? 'গ্রোথ বান্ডেল ও অ্যাড-অন' : 'Growth Bundle + Add-ons'}</option>
                  <option value="CUSTOM">{locale === 'bn' ? 'কাস্টম এন্টারপ্রাইজ কোট' : 'Custom Scoped Quote'}</option>
                </select>
              </div>
              <div>
                <label htmlFor="finder-timeline" className="block text-[var(--text-muted)] mb-1">
                  {locale === 'bn' ? '৫. সময়সীমা (ঐচ্ছিক)' : '5. Timeline (Optional)'}
                </label>
                <select
                  id="finder-timeline"
                  value={timeline}
                  onChange={(e) => {
                    markDiscoveryStart(objective);
                    setTimeline(e.target.value as FinderTimeline);
                  }}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2 text-[var(--text-primary)]"
                >
                  <option value="ANY">{locale === 'bn' ? 'নিশ্চিত নই / এড়িয়ে যান' : 'Not sure / Skip'}</option>
                  <option value="URGENT_7D">{locale === 'bn' ? 'দ্রুত শুরু (৭ দিন)' : 'Fast Sprint (7 Days)'}</option>
                  <option value="STANDARD_30D">{locale === 'bn' ? 'আদর্শ বাস্তবায়ন (৩০ দিন)' : 'Standard Delivery (30 Days)'}</option>
                  <option value="FLEXIBLE">{locale === 'bn' ? 'ধাপভিত্তিক নমনীয় সময়' : 'Flexible Phased Rollout'}</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div ref={resultsRef} className="lg:col-span-7 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-5 space-y-4">
          <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
            <div className="flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
              <p role="status">{locale === 'bn' ? result.rationale_bn : result.rationale_en}</p>
            </div>
            {fitNotes.length > 0 && (
              <ul className="pl-6 space-y-1 text-[11px] text-[var(--accent-gold)]">
                {fitNotes.map((note) => (
                  <li key={note}>• {note}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2.5">
            {result.services.map((svc, idx) => (
              <div
                key={svc.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 ${
                  idx === 0
                    ? 'border-[var(--border-gold)] bg-[var(--surface-elevated)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)]'
                }`}
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{svc.id}</span>
                    {idx === 0 && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                        {locale === 'bn' ? 'প্রাথমিক সুপারিশ' : 'Primary Match'}
                      </span>
                    )}
                    <StatusLabel
                      tone={svc.availability === 'ACTIVE' ? 'emerald' : 'gold'}
                      label={formatAvailabilityLabel(svc.availability)}
                    />
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? svc.name_bn : svc.name_en}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                    {locale === 'bn' ? svc.summary_bn : svc.summary_en}
                  </p>
                </div>
                <AppLink
                  to={`/services/${svc.slug}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)] shrink-0"
                >
                  <span>{locale === 'bn' ? 'কনফিগার করুন' : 'Configure'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </AppLink>
              </div>
            ))}
          </div>

          {(result.solutions.length > 0 || result.plans.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {result.solutions.length > 0 && (
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 space-y-1.5 text-xs">
                  <p className="font-semibold text-[var(--accent-gold)] flex items-center gap-1.5">
                    <PackageCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{locale === 'bn' ? 'সংশ্লিষ্ট সিগনেচার সলিউশন' : 'Complementary Solutions'}</span>
                  </p>
                  {result.solutions.map((sol) => (
                    <AppLink
                      key={sol.id}
                      to={`/solutions?solution=${encodeURIComponent(sol.id)}`}
                      className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                    >
                      <span className="font-tabular text-[var(--text-primary)] mr-1">{sol.id}</span>
                      {locale === 'bn' ? sol.name_bn : sol.name_en}
                    </AppLink>
                  ))}
                  <AppLink
                    to={`/solutions?solution=${encodeURIComponent(result.solutions[0].id)}`}
                    className="inline-block text-[var(--accent-primary)] hover:underline font-medium"
                  >
                    {locale === 'bn' ? 'সলিউশন দেখুন →' : 'Inspect Solutions →'}
                  </AppLink>
                </div>
              )}
              {result.plans.length > 0 && (
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 space-y-1.5 text-xs">
                  <p className="font-semibold text-[var(--accent-gold)] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{locale === 'bn' ? 'ম্যানেজড প্ল্যান' : 'Managed Retainers'}</span>
                  </p>
                  {result.plans.map((p) => (
                    <AppLink
                      key={p.id}
                      to={`/plans?plan=${encodeURIComponent(p.id)}`}
                      className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                    >
                      <span className="font-tabular text-[var(--text-primary)] mr-1">{p.id}</span>
                      {locale === 'bn' ? p.name_bn : p.name_en}
                    </AppLink>
                  ))}
                  <AppLink
                    to={`/plans?plan=${encodeURIComponent(result.plans[0].id)}`}
                    className="inline-block text-[var(--accent-primary)] hover:underline font-medium"
                  >
                    {locale === 'bn' ? 'প্ল্যান দেখুন →' : 'View Managed Plans →'}
                  </AppLink>
                </div>
              )}
            </div>
          )}

          {result.addons.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span className="font-medium text-[var(--text-secondary)]">
                {locale === 'bn' ? 'সামঞ্জস্যপূর্ণ অ্যাড-অন:' : 'Compatible Add-ons:'}
              </span>
              {result.addons.map((ad) => (
                <span
                  key={ad.id}
                  className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-0.5 font-tabular"
                >
                  {ad.id} · {locale === 'bn' ? ad.name_bn : ad.name_en}
                </span>
              ))}
            </div>
          )}

          <div
            style={{
              borderColor: 'var(--border-gold)',
              backgroundColor: 'var(--semantic-amber-bg)',
            }}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs"
          >
            <span className="text-[var(--text-primary)]">
              {result.recommendQuoteFallback
                ? locale === 'bn'
                  ? 'কাস্টম বা এন্টারপ্রাইজ স্কোপের জন্য সরাসরি কোটেশন অনুরোধ পাঠান।'
                  : 'Need tailored scope or pre-release pricing? Start a scoped quote with this context.'
                : locale === 'bn'
                  ? 'সরাসরি এই সুপারিশ নিয়ে কোটেশন অনুরোধ করতে পারেন।'
                  : 'Prefer a custom scoped proposal? Continue to Quote Desk with this context.'}
            </span>
            <AppLink
              to={quoteHref}
              data-testid="solution-finder-quote-cta"
              className="font-semibold text-[var(--accent-gold)] hover:underline whitespace-nowrap"
            >
              {locale === 'bn' ? 'কোটেশন অনুরোধ →' : 'Request Scoped Quote →'}
            </AppLink>
          </div>
        </div>
      </div>
    </section>
  );
};

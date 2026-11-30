import React, { useMemo, useState } from 'react';
import { ArrowRight, Compass, RotateCcw, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  recommendCanonicalSolutions,
  type FinderComplexity,
  type FinderEngagementMode,
  type FinderObjective,
} from '../../domain/solutionFinder';
import { AppLink } from '../../router';
import { StatusLabel } from '../ui/StateViews';

const OBJECTIVES: Array<{ id: FinderObjective; en: string; bn: string }> = [
  { id: 'LAUNCH_PRESENCE', en: 'Launch Website / Presence', bn: 'ওয়েবসাইট / লঞ্চ উপস্থিতি' },
  { id: 'SCALE_COMMERCE', en: 'E-Commerce / SaaS Product', bn: 'ই-কমার্স / SaaS প্রোডাক্ট' },
  { id: 'AUTOMATE_AI', en: 'AI & Workflow Automation', bn: 'এআই ও ওয়ার্কফ্লো অটোমেশন' },
  { id: 'BRAND_CREATIVE', en: 'Branding & Creative', bn: 'ব্র্যান্ডিং ও ক্রিয়েটিভ' },
  { id: 'GROWTH_MARKETING', en: 'Marketing & Growth Strategy', bn: 'মার্কেটিং ও গ্রোথ কৌশল' },
  { id: 'DOCS_PITCH', en: 'Pitch Decks & Documentation', bn: 'পিচ ডেক ও ডকুমেন্টেশন' },
];

export const SolutionFinder: React.FC = () => {
  const { catalog, locale } = useApp();
  const [objective, setObjective] = useState<FinderObjective>('LAUNCH_PRESENCE');
  const [engagementMode, setEngagementMode] = useState<FinderEngagementMode>('EITHER');
  const [complexity, setComplexity] = useState<FinderComplexity>('STANDARD');

  const result = useMemo(
    () => recommendCanonicalSolutions(catalog, { objective, engagementMode, complexity }),
    [catalog, objective, engagementMode, complexity],
  );

  const resetFinder = () => {
    setObjective('LAUNCH_PRESENCE');
    setEngagementMode('EITHER');
    setComplexity('STANDARD');
  };

  return (
    <section
      aria-label={locale === 'bn' ? 'ইন্টেলিজেন্ট সলিউশন ফাইন্ডার' : 'Intelligent Solution Finder'}
      className="rounded-2xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
            <Compass className="w-4 h-4" />
            <span>
              {locale === 'bn' ? 'গাইডেড ইন্টেলিজেন্ট ডিসকভারি' : 'Guided Intelligent Discovery'}
            </span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'আপনার প্রয়োজন অনুযায়ী সঠিক সেবা খুঁজুন' : 'Find the Right Canonical Solution'}
          </h2>
        </div>
        <button
          type="button"
          onClick={resetFinder}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[#C6A66D]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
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
                  onClick={() => setObjective(obj.id)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                    objective === obj.id
                      ? 'border-[#C6A66D] bg-[#C6A66D]/15 text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--text-secondary)] hover:border-[#C6A66D]/50'
                  }`}
                >
                  {locale === 'bn' ? obj.bn : obj.en}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? '২. কাজের ধরন' : '2. Engagement'}
              </label>
              <select
                value={engagementMode}
                onChange={(e) => setEngagementMode(e.target.value as FinderEngagementMode)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2"
              >
                <option value="EITHER">{locale === 'bn' ? 'যেকোনো' : 'One-Time or Managed'}</option>
                <option value="ONE_TIME">{locale === 'bn' ? 'এককালীন প্রজেক্ট' : 'One-Time Project'}</option>
                <option value="MANAGED">{locale === 'bn' ? 'ম্যানেজড রিটেইনার' : 'Managed Retainer'}</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">
                {locale === 'bn' ? '৩. স্কোপ মাত্রা' : '3. Scope Level'}
              </label>
              <select
                value={complexity}
                onChange={(e) => setComplexity(e.target.value as FinderComplexity)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 py-2"
              >
                <option value="STARTER">{locale === 'bn' ? 'স্টার্টার' : 'Starter'}</option>
                <option value="STANDARD">{locale === 'bn' ? 'স্ট্যান্ডার্ড' : 'Standard'}</option>
                <option value="ENTERPRISE">{locale === 'bn' ? 'এন্টারপ্রাইজ / কাস্টম' : 'Enterprise / Custom'}</option>
              </select>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-5 space-y-4">
          <div className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
            <Sparkles className="w-4 h-4 text-[#C6A66D] shrink-0 mt-0.5" />
            <p>{locale === 'bn' ? result.rationale_bn : result.rationale_en}</p>
          </div>

          <div className="space-y-2.5">
            {result.services.map((svc) => (
              <div
                key={svc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-tabular text-xs font-semibold text-[#C6A66D]">{svc.id}</span>
                    <StatusLabel
                      tone={svc.availability === 'ACTIVE' ? 'emerald' : 'gold'}
                      label={svc.availability}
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2459E0] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1e4bc4] shrink-0"
                >
                  <span>{locale === 'bn' ? 'কনফিগার করুন' : 'Configure'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </AppLink>
              </div>
            ))}
          </div>

          {result.recommendQuoteFallback && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#C6A66D]/40 bg-[#C6A66D]/10 px-4 py-3 text-xs">
              <span className="text-[var(--text-primary)]">
                {locale === 'bn'
                  ? 'কাস্টম বা এন্টারপ্রাইজ স্কোপের জন্য সরাসরি কোটেশন অনুরোধ পাঠান।'
                  : 'Need tailored scope or pre-release service pricing? Request a scoped quote.'}
              </span>
              <AppLink
                to="/quote/new"
                className="font-semibold text-[#C6A66D] hover:underline whitespace-nowrap"
              >
                {locale === 'bn' ? 'কোটেশন অনুরোধ →' : 'Request Custom Quote →'}
              </AppLink>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

import { useReducedMotion } from 'motion/react';
import React, { Suspense, useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, ChevronUp, Compass, Layers, Search, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { ContentSettingsRecord } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { HeroReveal } from '../../components/animations/HeroReveal';
import { OfficialLogoTile } from '../../components/brand/OfficialLogoTile';
import { AnimeGeometryMark } from '../../components/motion/AnimeChoreography';
import { BentoCardMotion, PageTransition } from '../../components/ui/MotionPrimitives';
import { LoadingView, StatusLabel } from '../../components/ui/StateViews';
import { SolutionFinder } from '../../components/discovery/SolutionFinder';

const HeroOrbitalScene = React.lazy(() => import('../../components/motion/HeroOrbitalScene'));

export const HomePage: React.FC = () => {
  const { catalog, demoRates, locale, t, repo, isDemoMode } = useApp();
  const reducedMotion = useReducedMotion();
  const { pathname, hash, navigate } = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contentSettings, setContentSettings] = useState<ContentSettingsRecord | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    if (pathname !== '/' || !hash || !catalog) return;
    const id = hash.slice(1);
    const timer = window.setTimeout(() => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
        target.focus({ preventScroll: true });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [pathname, hash, catalog, reducedMotion]);

  useEffect(() => {
    let active = true;
    repo.getContentSettings().then((res) => {
      if (!active) return;
      if (res.error) {
        setConfigError(res.error.message);
      } else if (res.data) {
        setContentSettings(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [repo]);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  if (!catalog) {
    return <LoadingView />;
  }

  const heroTitle =
    locale === 'bn'
      ? contentSettings?.hero_headline_bn ?? t.heroHeadline
      : contentSettings?.hero_headline_en ?? t.heroHeadline;

  const featuredIds = contentSettings?.featured_solution_ids ?? ['K01', 'K03', 'K04', 'K07'];
  const featuredSolutions = catalog.solutions.filter((s) => featuredIds.includes(s.id));
  const highlightedPlans = catalog.managed_plan_tiers.filter((plan, idx, arr) =>
    arr.findIndex((other) => other.parent_id === plan.parent_id) === idx,
  ).slice(0, 6);
  const launchSiteFixture = isDemoMode ? demoRates.find((r) => r.id === 'DEMO-APPROVED-LAUNCHSITE') : undefined;
  const formatReleaseCopy = (status: string) => {
    if (status === 'APPROVED') return locale === 'bn' ? 'অনুমোদিত' : 'Approved';
    if (status === 'PILOT_GATE') return t.marketplace.pilotNotice;
    return t.marketplace.draftNotice;
  };
  const contactEnabled = Boolean(contentSettings?.public_contact_enabled);
  const publicEmail =
    contactEnabled && contentSettings?.public_contact_email ? contentSettings.public_contact_email : null;
  const publicWhatsappUrl =
    contactEnabled &&
    contentSettings?.public_contact_whatsapp_url &&
    /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(contentSettings.public_contact_whatsapp_url)
      ? contentSettings.public_contact_whatsapp_url
      : null;

  return (
    <PageTransition>
      {/* Hero Section: Atelier Grid + Lazy Three.js Orbital Scene + Unmodified Official MSIT-LOGO-001 */}
      <section className="atelier-hero relative overflow-hidden border-b border-[var(--border-hairline)]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 atelier-grid opacity-40" />
        <div aria-hidden="true" className="absolute inset-0 opacity-30 lg:opacity-85 pointer-events-none">
          <Suspense fallback={<div className="absolute inset-0 bg-[var(--surface-canvas)]" />}>
            {!reducedMotion && <HeroOrbitalScene />}
          </Suspense>
        </div>

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 py-4 sm:py-16 lg:py-20">
          {/* Transparent Mode / Configuration Notice */}
          {(isDemoMode || configError) && (
            <div className="mb-3.5 sm:mb-8 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-elevated)]/92 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-xs leading-relaxed">
                  <span className="font-semibold text-[var(--accent-gold)]">
                    {isDemoMode
                      ? t.demoBannerTitle
                      : locale === 'bn'
                        ? 'প্রোডাকশন ব্যাকএন্ড সংযুক্ত নয় — শুধুমাত্র পাবলিক ক্যাটালগ প্রদর্শিত হচ্ছে'
                        : 'Production Backend Unconfigured — Public Catalog Discovery Mode'}
                  </span>
                  <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--text-secondary)]">
                    {isDemoMode ? t.demoBannerDesc : configError}
                  </span>
                </div>
              </div>
              {isDemoMode && (
                <AppLink
                  to="/services/w03-e-commerce-digital-storefront"
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
                >
                  {locale === 'bn' ? 'LaunchSite ডেমো ফিক্সচার দেখুন →' : 'Try Demo Checkout Fixture →'}
                </AppLink>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-12 items-center">
            <HeroReveal className="lg:col-span-7 space-y-4 sm:space-y-6 relative z-10">
              <div className="inline-flex items-center gap-2 border-b border-[var(--border-gold)] pb-1.5">
                <span aria-hidden="true" className="h-1.5 w-1.5 rotate-45 bg-[var(--accent-gold)]" />
                <p className="text-xs sm:text-sm font-semibold tracking-wide text-[var(--accent-gold)]">
                  {t.heroEyebrow}
                </p>
              </div>

              <h1 className="atelier-headline font-display font-semibold text-[var(--text-primary)]">
                {heroTitle}
              </h1>

              <p className="text-base sm:text-lg text-[var(--text-secondary)] max-w-2xl leading-relaxed">
                {t.heroSubcopy}
              </p>

              {/* Single Dominant Action -> Solution Finder + Secondary Services + Quiet Preview Link */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <AppLink
                  to="/#solution-finder"
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-6 py-3 text-sm sm:text-base font-semibold text-white hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{t.primaryCta}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </AppLink>

                <AppLink
                  to="/services"
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{t.secondaryCta}</span>
                </AppLink>

                <AppLink
                  to="/preview/launchsite"
                  className="px-2.5 py-2 text-xs sm:text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--accent-gold)] underline-offset-4 hover:underline whitespace-nowrap shrink-0"
                >
                  {t.tryPreviewCta} →
                </AppLink>
              </div>

              {/* Quick Catalog Search Bar */}
              <form onSubmit={handleQuickSearch} className="pt-2 max-w-xl">
                <label htmlFor="hero-quick-search" className="sr-only">
                  {t.marketplace.searchPlaceholder}
                </label>
                <div className="flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-1.5 focus-within:border-[var(--accent-primary)] transition-colors">
                  <Search className="w-4 h-4 text-[var(--text-muted)] ml-3 shrink-0" aria-hidden="true" />
                  <input
                    id="hero-quick-search"
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t.marketplace.searchPlaceholder}
                    className="w-full bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-[var(--surface-subtle)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] border border-transparent transition-colors whitespace-nowrap shrink-0"
                  >
                    {t.marketplace.searchButton}
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)] font-tabular pt-1">
                <span>
                  {catalog.counts.departments} {locale === 'bn' ? 'বিভাগ' : 'Departments'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {catalog.counts.services} {locale === 'bn' ? 'সেবা পরিবার' : 'Service Families'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {catalog.counts.unique_rates} {locale === 'bn' ? 'ক্যাটালগ স্কোপ' : 'Scoped Options'}
                </span>
              </div>
            </HeroReveal>

            {/* Right Visual Anchor: Atelier Framed Official MSIT-LOGO-001 + Anime.js Filigree */}
            <HeroReveal
              delayChildren={0.2}
              staggerDelay={0.1}
              yOffset={14}
              duration={0.44}
              itemClassName="w-full flex justify-center"
              className="lg:col-span-5 flex flex-col items-center justify-center space-y-4"
            >
              <OfficialLogoTile sizeClassName="w-full max-w-[330px]" variant="atelier" animateReveal />
              <AnimeGeometryMark className="w-56 h-14 opacity-85" />
            </HeroReveal>
          </div>
        </div>
      </section>

      {/* Outcome-Led Asymmetric Bento Grid */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{locale === 'bn' ? 'লক্ষ্যভিত্তিক প্রবেশ' : 'Outcome Architecture'}</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {t.outcomes.heading}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.outcomes.subheading}</p>
          </div>
          <AppLink
            to="/services"
            className="text-sm font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap"
          >
            {t.secondaryCta} →
          </AppLink>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {t.outcomes.items.map((item, idx) => (
            <BentoCardMotion key={item.id} index={idx}>
              <AppLink
                to={`/services?dept=${encodeURIComponent(item.deptId)}`}
                className={`group block h-full rounded-xl p-6 atelier-card atelier-card-interactive ${
                  idx < 2 ? 'border-[var(--border-gold)]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-hairline)]">
                  <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
                    DEPT {item.deptId} · 0{idx + 1}
                  </span>
                  <ArrowRight
                    className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-gold)] group-hover:translate-x-0.5 transition-all"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">{item.title}</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{item.subtitle}</p>
              </AppLink>
            </BentoCardMotion>
          ))}
        </div>

        <div className="mt-12">
          <SolutionFinder />
        </div>
      </section>

      {/* 7 Departments & Exact 39 Service Families Overview */}
      <section className="border-y border-[var(--border-hairline)] bg-[var(--surface-elevated)]/65">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div className="max-w-2xl space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{locale === 'bn' ? 'বিভাগভিত্তিক ক্যাটালগ' : 'Canonical Catalog Structure'}</span>
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                {t.departmentsSection.heading}
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.departmentsSection.subheading}</p>
            </div>
            <AppLink
              to="/services"
              className="text-sm font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap"
            >
              {t.secondaryCta} ({catalog.counts.services}) →
            </AppLink>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {catalog.departments.map((dept) => (
              <AppLink
                key={dept.id}
                to={`/services?dept=${dept.id}`}
                className="group rounded-xl p-5 atelier-card atelier-card-interactive flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-tabular">
                    <span className="font-semibold text-[var(--accent-gold)]">DEPT {dept.id}</span>
                    <span>
                      {dept.service_ids.length} {t.departmentsSection.servicesUnit}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-gold)] transition-colors">
                    {locale === 'bn' ? dept.name_bn : dept.name_en}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {locale === 'bn' ? dept.description_bn : dept.description_en}
                  </p>
                </div>
                <span className="text-xs font-medium text-[var(--accent-gold)] pt-2 border-t border-[var(--border-hairline)] inline-flex items-center justify-between">
                  <span>{t.departmentsSection.exploreDept}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </AppLink>
            ))}
          </div>
        </div>
      </section>

      {/* Embedded LaunchSite Showcase + Featured Solution Bundles */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">
              W03 / K01 · {locale === 'bn' ? 'ইন্টারেক্টিভ নমুনা' : 'Interactive Local Preview'}
            </span>
            <StatusLabel
              tone="gold"
              bordered
              label={locale === 'bn' ? 'প্রিভিউ স্টুডিও' : 'Preview Studio'}
            />
          </div>
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {locale === 'bn' ? 'LaunchSite স্টোরফ্রন্ট প্রিভিউ ও ডেমো কনফিগারেটর' : 'LaunchSite Interactive Storefront Preview'}
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {locale === 'bn'
              ? 'আপনার ব্যবসার নাম, লোগো, ব্র্যান্ড রঙ ও ৬টি পণ্য যোগ করে ডেস্কটপ ও মোবাইল লেআউট ব্রাউজারে যাচাই করুন। কোনো লাইভ সাইট প্রকাশ হয় না।'
              : 'Test your brand name, local logo file, accent color, and 6 synthetic SKUs across desktop and mobile viewports directly in your browser. Preview only — never publishes a live site.'}
          </p>
          {launchSiteFixture && (
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 space-y-1">
              <p className="text-xs text-[var(--accent-gold)] font-semibold">
                {locale === 'bn' ? 'পরীক্ষামূলক চেকআউট ফিক্সচার' : 'Test-Only Approved Checkout Fixture'}
              </p>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {locale === 'bn' ? launchSiteFixture.name_bn : launchSiteFixture.name_en}
              </p>
              <p className="font-tabular text-sm text-[var(--text-secondary)]">
                {formatBDTMinor(launchSiteFixture.price_minor, locale)} ({locale === 'bn' ? 'উদাহরণস্বরূপ' : 'Illustrative fixture'})
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-1">
            <AppLink
              to="/preview/launchsite"
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              {t.tryPreviewCta}
            </AppLink>
            <AppLink
              to="/services/w03-e-commerce-digital-storefront"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold-strong)] transition-colors whitespace-nowrap shrink-0"
            >
              {t.serviceDetail.configuratorTitle}
            </AppLink>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? 'প্রস্তাবিত সমাধান প্যাকেজসমূহ' : 'Featured Solution Bundles'}
            </h2>
            <AppLink
              to="/solutions"
              className="text-sm font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              {locale === 'bn' ? 'সব ১৪টি প্যাকেজ →' : 'All 14 solutions →'}
            </AppLink>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {featuredSolutions.map((sol) => (
              <div
                key={sol.id}
                className="rounded-xl p-5 atelier-card atelier-card-interactive flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-tabular">
                    <span className="font-semibold text-[var(--accent-gold)]">{sol.id}</span>
                    <StatusLabel tone="neutral" icon="lock" label={formatReleaseCopy(sol.source_release_status)} bordered />
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? sol.name_bn : sol.name_en}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {locale === 'bn' ? sol.scope_bn : sol.scope_en}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-hairline)] text-xs">
                  <span className="font-tabular font-medium text-[var(--accent-gold)]">
                    {formatBDTMinor(sol.price_minor, locale)}
                  </span>
                  <AppLink
                    to={`/solutions?solution=${encodeURIComponent(sol.id)}`}
                    className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-gold)] transition-colors"
                  >
                    {locale === 'bn' ? 'বিস্তারিত →' : 'Inspect →'}
                  </AppLink>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Managed Growth Plans Discovery Band (One-Time vs Ongoing Retainers) */}
      <section className="border-t border-[var(--border-hairline)] bg-[var(--surface-elevated)]/40">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                {locale === 'bn' ? 'চলমান পরিচালনা ও রক্ষণাবেক্ষণ' : 'Ongoing Retainers vs One-Time Projects'}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                {locale === 'bn'
                  ? 'ম্যানেজড গ্রোথ প্ল্যান (৯টি পরিবার · ১০টি স্তর)'
                  : 'Managed Growth Plans (9 Families · 10 Tiers)'}
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {locale === 'bn'
                  ? 'এককালীন সেবার পাশাপাশি নিয়মিত ওয়েব কেয়ার, কনটেন্ট, SEO ও অ্যাডস অপারেশনের জন্য নির্ধারিত মাসিক রিটেইনার। প্রতিটি প্ল্যান ম্যানুয়াল রিনিউয়াল ও স্কোপ অনুযায়ী পরিচালিত।'
                  : 'Complement one-time builds with structured monthly care, creative production, SEO, or growth operations. All plans follow explicit scope allowances and manual founder verification.'}
              </p>
            </div>
            <AppLink
              to="/plans"
              className="text-sm font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              {locale === 'bn' ? 'সব ১০টি প্ল্যান তুলনা করুন →' : 'Compare all 10 tiers →'}
            </AppLink>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {highlightedPlans.map((plan) => (
              <div
                key={plan.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 flex flex-col justify-between gap-3 hover:border-[var(--border-gold)] transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-tabular">
                    <span className="font-semibold text-[var(--accent-gold)]">{plan.id}</span>
                    <StatusLabel
                      tone="neutral"
                      icon="lock"
                      label={formatReleaseCopy(plan.source_release_status)}
                      bordered
                    />
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? plan.name_bn : plan.name_en}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                    {locale === 'bn' ? plan.allowance_summary_bn : plan.allowance_summary_en}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-hairline)] text-xs">
                  <span className="font-tabular text-[var(--accent-gold)]">
                    {formatBDTMinor(plan.price_minor, locale)}
                  </span>
                  <AppLink
                    to={`/plans?plan=${encodeURIComponent(plan.id)}`}
                    className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-gold)] transition-colors"
                  >
                    {locale === 'bn' ? 'বিস্তারিত →' : 'Inspect Plan →'}
                  </AppLink>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6-Step Expert Delivery Process */}
      <section className="border-y border-[var(--border-hairline)] bg-[var(--surface-elevated)]/55">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16">
          <div className="max-w-2xl mb-8 space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {t.processSection.heading}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.processSection.subheading}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {t.processSection.steps.map((step) => (
              <div
                key={step.num}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                  <span className="font-tabular text-xs font-semibold text-[var(--accent-gold)]">{step.num}</span>
                  <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--border-gold-strong)]" />
                </div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">{step.title}</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Scoped Accountability & FAQs */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-5">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            {t.trustSection.heading}
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{t.trustSection.subheading}</p>
          <div className="space-y-3">
            {t.trustSection.points.map((pt) => (
              <div
                key={pt.title}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-1.5"
              >
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">{pt.title}</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{pt.desc}</p>
              </div>
            ))}
            <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-4 space-y-1.5">
              <h3 className="text-sm font-semibold text-[var(--accent-gold)]">
                {locale === 'bn' ? 'Zero Double-Billing সুরক্ষা কাঠামো' : 'Zero Double-Billing Architecture'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {locale === 'bn'
                  ? 'সমাধান প্যাকেজ নিলে অন্তর্ভুক্ত একক সেবার জন্য আলাদা বিল হয় না, অ্যাড-অন কেবল সামঞ্জস্যপূর্ণ মূল সেবার সাথেই যুক্ত হয় এবং প্রতিটি অনুমোদিত পেমেন্টে একটিই রসিদ ইস্যু হয়।'
                  : 'Solution bundles consolidate component scopes without double-charging standalone items, add-ons attach strictly to compatible parents, and each verified payment produces a single ledger receipt.'}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {t.trustSection.faqHeading}
          </h2>
          <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)]">
            {t.trustSection.faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="p-5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left text-sm sm:text-base font-medium text-[var(--text-primary)]"
                  >
                    <span>{faq.q}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[var(--accent-gold)] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  {isOpen && <p className="mt-3 text-sm text-[var(--text-secondary)] leading-relaxed">{faq.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Conversion & Guided Next-Step Section */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 pb-8">
        <div className="rounded-2xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
              {locale === 'bn' ? 'পরবর্তী পদক্ষেপ' : 'Ready to Scope'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {locale === 'bn'
                ? 'আপনার ব্যবসার ডিজিটাল সিস্টেম নির্মাণে প্রস্তুত?'
                : 'Ready to scope your digital platform or campaign?'}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {locale === 'bn'
                ? 'সলিউশন ফাইন্ডার দিয়ে সঠিক সেবা খুঁজুন, ৩৯টি সেবা পরিবার যাচাই করুন অথবা আপনার ব্যবসার লক্ষ্য জানিয়ে স্কোপড কোটেশন অনুরোধ পাঠান।'
                : 'Use Solution Finder for tailored recommendations, explore all 39 service families, or request a founder-reviewed scoped quotation.'}
            </p>
            {(publicEmail || publicWhatsappUrl) && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-tabular text-[var(--text-secondary)]">
                {publicEmail && (
                  <a href={`mailto:${publicEmail}`} className="text-[var(--accent-gold)] hover:underline">
                    {publicEmail}
                  </a>
                )}
                {publicWhatsappUrl && (
                  <a
                    href={publicWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
                  >
                    <span>WhatsApp</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <AppLink
              to="/#solution-finder"
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap"
            >
              <span>{t.primaryCta}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </AppLink>
            <AppLink
              to="/services"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] hover:border-[var(--border-gold-strong)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] whitespace-nowrap"
            >
              {t.secondaryCta}
            </AppLink>
            <AppLink
              to="/quotes/new"
              className="rounded-lg border border-[var(--border-gold)] px-4 py-2.5 text-sm font-medium text-[var(--accent-gold)] hover:border-[var(--border-gold-strong)] whitespace-nowrap"
            >
              {t.cart.submitQuote}
            </AppLink>
          </div>
        </div>
      </section>
    </PageTransition>
  );
};

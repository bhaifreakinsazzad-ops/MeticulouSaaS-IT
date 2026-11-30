import React, { Suspense, useEffect, useState } from 'react';
import { motion, type Variants } from 'motion/react';
import { ArrowRight, ChevronDown, ChevronUp, Search, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatBDTMinor } from '../../domain/pricing';
import type { ContentSettingsRecord } from '../../domain/types';
import { AppLink, useRouter } from '../../router';
import { OfficialLogoTile } from '../../components/brand/OfficialLogoTile';
import { AnimeGeometryMark } from '../../components/motion/AnimeChoreography';
import { BentoCardMotion, PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView } from '../../components/ui/StateViews';

const HeroOrbitalScene = React.lazy(() => import('../../components/motion/HeroOrbitalScene'));

const heroStaggerContainer: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.05,
    },
  },
};

const heroStaggerItem: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.42,
      ease: [0.22, 1, 0.36, 1],
    },
  },
};

const heroBrandEmblemItem: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.48,
      ease: [0.22, 1, 0.36, 1],
    },
  },
};

export const HomePage: React.FC = () => {
  const { catalog, demoRates, locale, t, repo, isDemoMode } = useApp();
  const { navigate } = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contentSettings, setContentSettings] = useState<ContentSettingsRecord | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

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

  if (!isDemoMode && configError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <ErrorView
          code="NOT_CONFIGURED"
          title={locale === 'bn' ? 'প্রোডাকশন ব্যাকএন্ড সংযুক্ত নয়' : 'Production Backend Not Configured'}
          message={configError}
        />
      </div>
    );
  }

  if (!catalog) {
    return <LoadingView />;
  }

  const heroTitle =
    locale === 'bn'
      ? contentSettings?.hero_headline_bn ?? t.heroHeadline
      : contentSettings?.hero_headline_en ?? t.heroHeadline;

  const featuredIds = contentSettings?.featured_solution_ids ?? ['K01', 'K03', 'K04', 'K07'];
  const featuredSolutions = catalog.solutions.filter((s) => featuredIds.includes(s.id));
  const launchSiteFixture = demoRates.find((r) => r.id === 'DEMO-APPROVED-LAUNCHSITE');

  return (
    <PageTransition>
      {/* Hero Section with lazy Three.js Orbital Scene & Unmodified Official Emblem */}
      <section className="relative overflow-hidden border-b border-[var(--border-hairline)]">
        <Suspense fallback={<div aria-hidden="true" className="absolute inset-0 bg-[#101114]" />}>
          <HeroOrbitalScene />
        </Suspense>

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          {/* Transparent Demo Notice */}
          <div className="mb-8 rounded-xl border border-[#C6A66D]/40 bg-[var(--surface-elevated)]/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#C6A66D] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs leading-relaxed">
                <span className="font-semibold text-[#C6A66D]">{t.demoBannerTitle}</span>
                <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                <span className="text-[var(--text-secondary)]">{t.demoBannerDesc}</span>
              </div>
            </div>
            <AppLink
              to="/services/w03-e-commerce-digital-storefront"
              className="text-xs font-medium text-[#2459E0] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              {locale === 'bn' ? 'LaunchSite ডেমো ফিক্সচার দেখুন →' : 'Try Demo Checkout Fixture →'}
            </AppLink>
          </div>

          <motion.div
            variants={heroStaggerContainer}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center"
          >
            <div className="lg:col-span-7 space-y-6 relative z-10">
              <motion.p
                variants={heroStaggerItem}
                className="text-xs sm:text-sm font-medium tracking-wide text-[#C6A66D]"
              >
                {t.heroEyebrow}
              </motion.p>

              <motion.h1
                variants={heroStaggerItem}
                className="font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-semibold tracking-tight leading-[1.15] text-[var(--text-primary)]"
              >
                {heroTitle}
              </motion.h1>

              <motion.p
                variants={heroStaggerItem}
                className="text-base sm:text-lg text-[var(--text-secondary)] max-w-2xl leading-relaxed"
              >
                {t.heroSubcopy}
              </motion.p>

              {/* Single Dominant Action + Quiet Secondary Actions */}
              <motion.div variants={heroStaggerItem} className="flex flex-wrap items-center gap-3 pt-1">
                <AppLink
                  to="/services"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#2459E0] px-6 py-3 text-sm sm:text-base font-medium text-white hover:bg-[#1D49BD] transition-colors"
                >
                  <span>{t.primaryCta}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </AppLink>

                <AppLink
                  to="/preview/launchsite"
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] hover:border-[#C6A66D] transition-colors"
                >
                  <span>{t.tryPreviewCta}</span>
                </AppLink>

                <AppLink
                  to="/solutions"
                  className="px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline-offset-4 hover:underline"
                >
                  {t.nav.solutions} (14)
                </AppLink>
              </motion.div>

              {/* Quick Catalog Search Bar */}
              <motion.form variants={heroStaggerItem} onSubmit={handleQuickSearch} className="pt-2 max-w-xl">
                <label htmlFor="hero-quick-search" className="sr-only">
                  {t.marketplace.searchPlaceholder}
                </label>
                <div className="flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-1.5 focus-within:border-[#2459E0]">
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
                    className="rounded-lg bg-[var(--surface-subtle)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[#C6A66D]/20 transition-colors whitespace-nowrap shrink-0"
                  >
                    {t.marketplace.searchButton}
                  </button>
                </div>
              </motion.form>

              <motion.p variants={heroStaggerItem} className="text-xs text-[var(--text-muted)] font-tabular">
                {catalog.counts.departments} {locale === 'bn' ? 'বিভাগ' : 'Departments'} · {catalog.counts.services}{' '}
                {locale === 'bn' ? 'সেবা পরিবার' : 'Service Families'} · {catalog.counts.unique_rates}{' '}
                {locale === 'bn' ? 'উৎস রেট (খসড়া)' : 'Draft Source Rates'}
              </motion.p>
            </div>

            {/* Right Visual Anchor: Unmodified Official MSIT-LOGO-001 + Anime.js Filigree */}
            <motion.div
              variants={heroBrandEmblemItem}
              className="lg:col-span-5 flex flex-col items-center justify-center space-y-4"
            >
              <OfficialLogoTile sizeClassName="w-full max-w-[340px]" animateReveal />
              <AnimeGeometryMark className="w-56 h-16 opacity-80" />
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* Outcome-Led 6-Card Bento Grid */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16">
        <div className="max-w-2xl mb-8 space-y-2">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            {t.outcomes.heading}
          </h2>
          <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.outcomes.subheading}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {t.outcomes.items.map((item, idx) => (
            <BentoCardMotion key={item.id} index={idx}>
              <AppLink
                to={`/services?dept=${encodeURIComponent(item.deptId)}`}
                className="group block h-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 hover:border-[#C6A66D] transition-colors"
              >
                <div className="flex items-center justify-between gap-3 mb-3">
                  <span className="font-tabular text-xs font-medium text-[#C6A66D]">
                    {item.deptId} · 0{idx + 1}
                  </span>
                  <ArrowRight
                    className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[#C6A66D] group-hover:translate-x-0.5 transition-all"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">{item.title}</h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{item.subtitle}</p>
              </AppLink>
            </BentoCardMotion>
          ))}
        </div>
      </section>

      {/* 7 Departments & Exact 39 Service Families Overview */}
      <section className="border-y border-[var(--border-hairline)] bg-[var(--surface-elevated)]/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                {t.departmentsSection.heading}
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)]">{t.departmentsSection.subheading}</p>
            </div>
            <AppLink
              to="/services"
              className="text-sm font-medium text-[#2459E0] dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              {t.secondaryCta} ({catalog.counts.services}) →
            </AppLink>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {catalog.departments.map((dept) => (
              <AppLink
                key={dept.id}
                to={`/services?dept=${dept.id}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 hover:border-[#C6A66D] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-tabular">
                    <span>DEPT {dept.id}</span>
                    <span>
                      {dept.service_ids.length} {t.departmentsSection.servicesUnit}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? dept.name_bn : dept.name_en}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {locale === 'bn' ? dept.description_bn : dept.description_en}
                  </p>
                </div>
                <span className="text-xs font-medium text-[#C6A66D]">
                  {t.departmentsSection.exploreDept} →
                </span>
              </AppLink>
            ))}
          </div>
        </div>
      </section>

      {/* Embedded LaunchSite Showcase + Featured Solution Bundles */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-6 sm:p-8 space-y-5">
          <div className="text-xs font-medium text-[#C6A66D]">
            W03 / K01 · {locale === 'bn' ? 'ইন্টারেক্টিভ নমুনা' : 'Interactive Local Preview'}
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
              <p className="text-xs text-[#C6A66D] font-medium">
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
              className="rounded-lg bg-[#2459E0] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD] transition-colors"
            >
              {t.tryPreviewCta}
            </AppLink>
            <AppLink
              to="/services/w03-e-commerce-digital-storefront"
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[#C6A66D] transition-colors"
            >
              {t.serviceDetail.configuratorTitle}
            </AppLink>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              {locale === 'bn' ? 'প্রস্তাবিত সমাধান প্যাকেজ (খসড়া)' : 'Featured Solution Bundles (Draft Scope)'}
            </h2>
            <AppLink to="/solutions" className="text-sm font-medium text-[#2459E0] dark:text-sky-400 hover:underline">
              {locale === 'bn' ? 'সব ১৪টি প্যাকেজ →' : 'All 14 solutions →'}
            </AppLink>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {featuredSolutions.map((sol) => (
              <div
                key={sol.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-tabular text-[var(--text-muted)]">
                    <span>{sol.id}</span>
                    <span>{sol.source_release_status}</span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    {locale === 'bn' ? sol.name_bn : sol.name_en}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {locale === 'bn' ? sol.scope_bn : sol.scope_en}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)] text-xs">
                  <span className="font-tabular text-[#C6A66D]">{formatBDTMinor(sol.price_minor, locale)}</span>
                  <AppLink to="/solutions" className="font-medium text-[var(--text-primary)] hover:text-[#C6A66D]">
                    {locale === 'bn' ? 'বিস্তারিত →' : 'Inspect →'}
                  </AppLink>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6-Step Expert Delivery Process */}
      <section className="border-y border-[var(--border-hairline)] bg-[var(--surface-elevated)]/50">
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
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-5 space-y-2"
              >
                <span className="font-tabular text-xs font-semibold text-[#C6A66D]">{step.num}</span>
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
          <div className="space-y-4">
            {t.trustSection.points.map((pt) => (
              <div
                key={pt.title}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-1.5"
              >
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">{pt.title}</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{pt.desc}</p>
              </div>
            ))}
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
                      <ChevronUp className="w-4 h-4 text-[#C6A66D] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    )}
                  </button>
                  {isOpen && <p className="mt-3 text-sm text-[var(--text-secondary)] leading-relaxed">{faq.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </PageTransition>
  );
};

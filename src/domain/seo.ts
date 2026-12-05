import type { CatalogSummary, ContentSettingsRecord, Locale } from './types';

export const CANONICAL_ORIGIN = 'https://app-meticulousaas.nonspot.shop';

export interface RouteSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: 'index, follow' | 'noindex, nofollow';
  ogType: 'website' | 'product';
  jsonLd: Array<Record<string, unknown>>;
}

const PRIVATE_PREFIXES = ['/app', '/admin', '/checkout', '/cart', '/quotes', '/login', '/register', '/reset', '/auth'];

export function isPrivateNoIndexRoute(pathname: string): boolean {
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return PRIVATE_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

function normalizePrivateCanonicalPath(clean: string): string {
  if (/^\/app\/orders\/[^/]+$/i.test(clean)) return '/app/orders';
  if (/^\/checkout\/[^/]+$/i.test(clean)) return '/checkout';
  return clean;
}

export function resolveRouteSeo(
  pathname: string,
  catalog: CatalogSummary | null | undefined,
  locale: Locale = 'en',
  contentSettings?: ContentSettingsRecord | null,
): RouteSeoMetadata {
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const canonicalUrl = `${CANONICAL_ORIGIN}${clean === '/' ? '/' : clean}`;

  if (isPrivateNoIndexRoute(clean)) {
    return {
      title:
        locale === 'bn'
          ? 'নিরাপদ সেশন — MeticulouSaaS IT'
          : 'Protected Workspace & Commerce — MeticulouSaaS IT',
      description:
        'Private authenticated customer workspace, checkout, quotation desk, and founder governance console for MeticulouSaaS IT.',
      canonicalUrl: `${CANONICAL_ORIGIN}${normalizePrivateCanonicalPath(clean)}`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      jsonLd: [],
    };
  }

  const orgSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'MeticulouSaaS IT',
    url: CANONICAL_ORIGIN,
    ...(contentSettings?.public_contact_enabled && contentSettings.public_contact_email
      ? { email: contentSettings.public_contact_email }
      : {}),
    slogan: 'Every Digital Need. One Intelligent Solution.',
    areaServed: 'BD',
  };

  if (clean === '/') {
    const professionalServiceSchema: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'ProfessionalService',
      name: 'MeticulouSaaS IT',
      url: CANONICAL_ORIGIN,
      description:
        'Bangladesh-first SI-powered digital solutions platform and SaaS agency across 7 departments and 39 service families.',
      areaServed: 'Bangladesh',
      serviceType: [
        'SaaS & Product Engineering',
        'Artificial & Synthetic Intelligence',
        'Web & Digital Commerce',
        'Business Strategy & Intelligence',
        'Branding & Creative Production',
        'Business Communication & Documentation',
        'Marketing, Sales & Growth',
      ],
    };
    const faqSchema: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Why do canonical catalog items show Pending approval instead of prices?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Only explicitly approved prices and available services are published. Where pricing or scope requires confirmation, request a scoped quotation.',
          },
        },
        {
          '@type': 'Question',
          name: 'Does submitting a payment reference immediately confirm my order?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. Payment submission moves the order to PAYMENT_REVIEW until founder ledger verification confirms payment and issues a watermarked receipt.',
          },
        },
        {
          '@type': 'Question',
          name: 'How does Zero Double-Billing work?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Solution bundles include constituent scope without double-charging standalone equivalents, and compatible add-ons attach strictly to valid parent service families.',
          },
        },
      ],
    };

    return {
      title: 'MeticulouSaaS IT — Every Digital Need. One Intelligent Solution.',
      description:
        'Bangladesh-first SI-powered digital solutions platform and SaaS agency. Explore 7 departments, 39 service families, 14 solution bundles, and 9 managed plan families.',
      canonicalUrl: `${CANONICAL_ORIGIN}/`,
      robots: 'index, follow',
      ogType: 'website',
      jsonLd: [orgSchema, professionalServiceSchema, faqSchema],
    };
  }

  if (clean.startsWith('/services/')) {
    const rawSlug = clean.slice('/services/'.length);
    if (!rawSlug.includes('/')) {
      let slug: string | null = null;
      try {
        slug = decodeURIComponent(rawSlug);
      } catch {
        slug = null;
      }
      const svc = slug ? catalog?.services.find((s) => s.slug === slug && s.publication !== 'ARCHIVED') : undefined;
      if (svc) {
        const serviceSchema: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'Service',
          serviceType: svc.name_en,
          name: `${svc.id} · ${svc.name_en}`,
          description: svc.summary_en,
          provider: {
            '@type': 'Organization',
            name: 'MeticulouSaaS IT',
            url: CANONICAL_ORIGIN,
          },
          areaServed: 'Bangladesh',
          url: canonicalUrl,
        };
        return {
          title:
            locale === 'bn'
              ? `${svc.id} · ${svc.name_bn} — MeticulouSaaS IT`
              : `${svc.id} · ${svc.name_en} — MeticulouSaaS IT`,
          description: locale === 'bn' ? svc.summary_bn : svc.summary_en,
          canonicalUrl,
          robots: 'index, follow',
          ogType: 'product',
          jsonLd: [orgSchema, serviceSchema],
        };
      }
    }
  }

  if (clean === '/services') {
    return {
      title:
        locale === 'bn'
          ? 'সেবা মার্কেটপ্লেস (৩৯টি পরিবার) — MeticulouSaaS IT'
          : 'Service Marketplace (39 Families) — MeticulouSaaS IT',
      description:
        'Explore 7 departments and 39 canonical digital service families with side-by-side comparison, scope boundaries, and add-on configuration.',
      canonicalUrl,
      robots: 'index, follow',
      ogType: 'website',
      jsonLd: [orgSchema],
    };
  }

  if (clean === '/solutions') {
    return {
      title:
        locale === 'bn'
          ? 'সমাধান প্যাকেজ (১৪টি বান্ডেল) — MeticulouSaaS IT'
          : 'Curated Solution Bundles (14) — MeticulouSaaS IT',
      description:
        '14 bundled digital transformation solutions protected by Zero Double-Billing rules and scoped quote pricing.',
      canonicalUrl,
      robots: 'index, follow',
      ogType: 'website',
      jsonLd: [orgSchema],
    };
  }

  if (clean === '/plans') {
    return {
      title:
        locale === 'bn'
          ? 'ম্যানেজড কেয়ার প্ল্যান (৯ পরিবার / ১০ স্তর) — MeticulouSaaS IT'
          : 'Managed Retainer Plans (9 Families / 10 Tiers) — MeticulouSaaS IT',
      description:
        'Compare managed service plans, scope and applicable billing terms. Renewal and payment conditions follow the approved engagement.',
      canonicalUrl,
      robots: 'index, follow',
      ogType: 'website',
      jsonLd: [orgSchema],
    };
  }

  if (clean === '/preview/launchsite') {
    return {
      title: 'LaunchSite Interactive Storefront Preview — MeticulouSaaS IT',
      description:
        'Preview your store name, local logo, accent color, and starter SKUs across desktop and mobile frames locally in your browser.',
      canonicalUrl,
      robots: 'index, follow',
      ogType: 'website',
      jsonLd: [orgSchema],
    };
  }

  if (clean === '/search') {
    return {
      title: 'Search & Solution Finder — MeticulouSaaS IT',
      description:
        'Search 39 service families, 14 solution bundles, 9 managed plan families, or run the interactive Solution Finder.',
      canonicalUrl,
      robots: 'index, follow',
      ogType: 'website',
      jsonLd: [orgSchema],
    };
  }

  return {
    title:
      locale === 'bn'
        ? '404 — পাতা পাওয়া যায়নি — MeticulouSaaS IT'
        : '404 — Page Not Found — MeticulouSaaS IT',
    description: 'The requested MeticulouSaaS IT page was not found.',
    canonicalUrl: `${CANONICAL_ORIGIN}/`,
    robots: 'noindex, nofollow',
    ogType: 'website',
    jsonLd: [],
  };
}

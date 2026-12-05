import type { RateOptionDTO, ServiceFamilyDTO } from './types';

export interface ServiceFaqItem {
  q_en: string;
  q_bn: string;
  a_en: string;
  a_bn: string;
}

export interface ServiceGuidanceProfile {
  fit_en: string;
  fit_bn: string;
  deliverables_en: string[];
  deliverables_bn: string[];
  revision_policy_en: string;
  revision_policy_bn: string;
  exclusions_en: string[];
  exclusions_bn: string[];
  required_inputs_en: string[];
  required_inputs_bn: string[];
  faqs: ServiceFaqItem[];
}

export function getServiceGuidance(
  service: ServiceFamilyDTO,
  selectedRate: RateOptionDTO | null,
): ServiceGuidanceProfile {
  const dept = service.department_id.toUpperCase();
  const id = service.id.toUpperCase();
  const isStorefront = id === 'W03' || selectedRate?.id.toUpperCase().includes('LAUNCHSITE') === true;

  const baseZdbEn =
    id === 'W03'
      ? 'W03 LaunchSite shares unified accounting with K01 under Zero Double-Billing — bundle selection never double-charges standalone equivalents. Scoped revisions follow the bounded revision cap attached to your order.'
      : 'Compatible add-ons bind strictly to valid parent scopes with zero overlapping charge. Deliverables follow the bounded revision allowance recorded on your order.';
  const baseZdbBn =
    id === 'W03'
      ? 'Zero Double-Billing নীতির আওতায় W03 LaunchSite ও K01 বান্ডেল একক স্কোপ হিসাব ব্যবহার করে — দ্বিগুণ বিল হয় না। অর্ডারে নির্ধারিত সীমার মধ্যে রিভিশন পরিচালিত হয়।'
      : 'সামঞ্জস্যপূর্ণ অ্যাড-অন কেবল মূল সেবার সাথেই যুক্ত হয় এবং কখনো দ্বিগুণ চার্জ হয় না। অর্ডারের নির্ধারিত সীমার মধ্যে রিভিশন প্রদান করা হয়।';

  if (isStorefront) {
    return {
      fit_en:
        'Built for Bangladesh-first retailers and D2C brands launching a structured digital storefront without bloated enterprise setup.',
      fit_bn:
        'বাংলাদেশের রিটেইল ও D2C ব্র্যান্ডগুলোর জন্য দ্রুত এবং সুশৃঙ্খল ডিজিটাল স্টোরফ্রন্ট চালুর জন্য উপযোগী।',
      deliverables_en: [
        'Configured storefront storefront architecture matched to the selected variant scope',
        'Mobile-first product catalog layout, inquiry/checkout flow, and manual payment guidance',
        'Private deliverable handover package and setup verification notes in your Workspace',
      ],
      deliverables_bn: [
        'নির্বাচিত ভ্যারিয়েন্ট অনুযায়ী সম্পূর্ণ স্টোরফ্রন্ট কাঠামো ও কনফিগারেশন',
        'মোবাইল-প্রথম পণ্য তালিকা, অর্ডার/ইনকোয়ারি প্রবাহ ও ম্যানুয়াল পেমেন্ট নির্দেশনা',
        'ওয়ার্কস্পেসে প্রাইভেট ডেলিভারি প্যাকেজ ও সেটআপ যাচাই নোট',
      ],
      revision_policy_en: baseZdbEn,
      revision_policy_bn: baseZdbBn,
      exclusions_en: [
        'Domain registration fees, third-party cloud hosting renewals, and paid SSL/email mailboxes remain external client expenses.',
        'Live payment gateway merchant activation depends on third-party aggregator KYC approval.',
      ],
      exclusions_bn: [
        'ডোমেইন রেজিস্ট্রেশন, তৃতীয় পক্ষের ক্লাউড হোস্টিং ও ইমেইল সাবস্ক্রিপশন খরচ আলাদা।',
        'লাইভ পেমেন্ট গেটওয়ে চালু হওয়া তৃতীয় পক্ষের মার্চেন্ট অনুমোদনের ওপর নির্ভরশীল।',
      ],
      required_inputs_en: [
        'Business profile & store contact summary',
        'Official brand logo & color references uploaded to Brand Assets',
        'Initial starter product SKUs (names, BDT pricing, notes) inside Workspace Products',
        'Domain/DNS ownership confirmation (never share passwords or OTPs)',
      ],
      required_inputs_bn: [
        'ব্যবসার প্রোফাইল ও স্টোর যোগাযোগের বিবরণ',
        'ব্র্যান্ড অ্যাসেটসে অফিশিয়াল লোগো ও ব্র্যান্ড রঙ আপলোড',
        'ওয়ার্কস্পেস প্রোডাক্টসে প্রাথমিক পণ্য তালিকা (নাম, মূল্য ও বিবরণ)',
        'ডোমেইন মালিকানা নিশ্চিতকরণ (কখনোই পাসওয়ার্ড বা ওটিপি দেবেন না)',
      ],
      faqs: [
        {
          q_en: 'How many products do I need ready before fulfillment begins?',
          q_bn: 'কাজ শুরু করার জন্য কয়টি পণ্যের তথ্য প্রস্তুত থাকতে হবে?',
          a_en: 'Add your starter SKUs inside Workspace → Products after checkout; the founder confirms asset readiness before moving your order into active build.',
          a_bn: 'অর্ডার করার পর Workspace → Products অংশে আপনার প্রাথমিক পণ্যের তালিকা যোগ করুন; ফাউন্ডার যাচাইয়ের পর মূল নির্মাণ শুরু হবে।',
        },
        {
          q_en: 'Can I preview my storefront branding before requesting a quote?',
          q_bn: 'কোটেশন নেওয়ার আগে কি ব্র্যান্ডিং প্রিভিউ দেখা যাবে?',
          a_en: 'Yes — open the local LaunchSite Preview Studio to test logo, accent colors, and starter SKUs directly in your browser.',
          a_bn: 'হ্যাঁ — LaunchSite প্রিভিউ স্টুডিওতে ব্রাউজারের ভেতরেই লোগো, ব্র্যান্ড রঙ ও নমুনা পণ্য পরীক্ষা করা যাবে।',
        },
      ],
    };
  }

  if (dept === 'W') {
    return {
      fit_en:
        'Designed for founders and service businesses needing a credible web presence, conversion landing page, or structured appointment flow.',
      fit_bn:
        'বিশ্বাসযোগ্য বিজনেস ওয়েবসাইট, কনভার্সন ল্যান্ডিং পেজ বা বুকিং ফ্লো প্রয়োজন এমন ব্যবসা ও সেবাদাতার জন্য উপযোগী।',
      deliverables_en: [
        'Responsive desktop and mobile layout aligned with your bilingual audience (BN/EN)',
        'Lead capture, inquiry, or booking workflow tested across form states',
        'Clean deployment bundle and handover notes inside Workspace Deliveries',
      ],
      deliverables_bn: [
        'বাংলা ও ইংরেজি পাঠকদের উপযোগী রেসপন্সিভ ডেস্কটপ ও মোবাইল লেআউট',
        'যাচাইকৃত লিড, ইনকোয়ারি বা অ্যাপয়েন্টমেন্ট বুকিং ফ্লো',
        'ওয়ার্কস্পেস ডেলিভারিতে চূড়ান্ত কোড/অ্যাসেট ও হস্তান্তর নোট',
      ],
      revision_policy_en: baseZdbEn,
      revision_policy_bn: baseZdbBn,
      exclusions_en: [
        'Domain registration, DNS hosting, and stock photography licenses remain external expenses unless scoped via add-on.',
        'Ongoing content updates or monthly backups require an explicit Managed Care plan.',
      ],
      exclusions_bn: [
        'ডোমেইন রেজিস্ট্রেশন ও হোস্টিং ফি আলাদা; প্রয়োজন হলে অ্যাড-অন বা পৃথক অনুমোদন লাগে।',
        'মাসিক রক্ষণাবেক্ষণ ও নিয়মিত আপডেটের জন্য আলাদা ম্যানেজড প্ল্যান প্রয়োজন।',
      ],
      required_inputs_en: [
        'Business profile, target audience, and key call-to-action goals',
        'Brand logo or visual references in Workspace Assets (no product SKUs required)',
        'Draft section copy, contact details, or booking rules in your brief notes',
      ],
      required_inputs_bn: [
        'ব্যবসার প্রোফাইল, লক্ষ্য গ্রাহক ও মূল CTA লক্ষ্য',
        'ওয়ার্কস্পেস অ্যাসেটসে লোগো বা ভিজ্যুয়াল রেফারেন্স (পণ্য SKU প্রয়োজন নেই)',
        'পৃষ্ঠার খসড়া কনটেন্ট, ঠিকানা বা বুকিং সময়সূচি',
      ],
      faqs: [
        {
          q_en: 'Do I need an e-commerce product list for a standard website or booking page?',
          q_bn: 'সাধারণ ওয়েবসাইট বা বুকিং পেজের জন্য কি পণ্যের SKU তালিকা লাগবে?',
          a_en: 'No. Product SKUs apply only to W03 Storefront engagements. Standard W01, W02, and W04 scopes only require business profile details, brand files, and page goals.',
          a_bn: 'না। পণ্যের SKU কেবল W03 স্টোরফ্রন্টের জন্য প্রযোজ্য। W01, W02 বা W04 সেবার জন্য ব্যবসার তথ্য, লোগো ও পেজের লক্ষ্যই যথেষ্ট।',
        },
      ],
    };
  }

  if (dept === 'S') {
    return {
      fit_en:
        'Built for leadership teams seeking market validation, competitive clarity, operational audits, or execution roadmaps before investing in build.',
      fit_bn:
        'নির্মাণ শুরু করার আগে বাজার যাচাই, প্রতিযোগী বিশ্লেষণ, অপারেশনাল অডিট বা রোডম্যাপ পেতে চাওয়া উদ্যোক্তাদের জন্য উপযোগী।',
      deliverables_en: [
        'Structured research, audit findings, and prioritized commercial recommendations',
        'Executive PDF/deck summary delivered privately through Workspace Files',
        'Clear next-step implementation mapping across relevant MeticulouSaaS IT services',
      ],
      deliverables_bn: [
        'সুগঠিত বাজার গবেষণা, অডিট বিশ্লেষণ ও অগ্রাধিকারভিত্তিক সুপারিশ',
        'ওয়ার্কস্পেস ফাইলে প্রাইভেট এক্সিকিউটিভ রিপোর্ট বা ডেক',
        'পরবর্তী বাস্তবায়নের জন্য সুস্পষ্ট ধাপ ও সেবা রোডম্যাপ',
      ],
      revision_policy_en: baseZdbEn,
      revision_policy_bn: baseZdbBn,
      exclusions_en: [
        'Research and advisory outputs do not include software coding, ad spend, or legal compliance certification.',
        'Third-party paid market reports are not purchased unless explicitly included in a scoped quote.',
      ],
      exclusions_bn: [
        'অ্যাডভাইজরি ও অডিট সেবায় সফটওয়্যার কোডিং বা আইনি সার্টিফিকেশন অন্তর্ভুক্ত নয়।',
        'তৃতীয় পক্ষের পেইড রিসার্চ রিপোর্ট অনুমোদিত কোটেশন ছাড়া অন্তর্ভুক্ত থাকে না।',
      ],
      required_inputs_en: [
        'Business context, current bottleneck, and decision horizon',
        'Existing metrics, competitor names, or operational questions (no logo or SKUs required)',
      ],
      required_inputs_bn: [
        'ব্যবসার বর্তমান অবস্থা, মূল চ্যালেঞ্জ ও সিদ্ধান্তের সময়সীমা',
        'বর্তমান তথ্য, প্রতিযোগী বা অপারেশনাল প্রশ্ন (লোগো বা পণ্য SKU প্রয়োজন নেই)',
      ],
      faqs: [
        {
          q_en: 'Do strategy & audit orders require uploading logos or product catalogs?',
          q_bn: 'স্ট্র্যাটেজি ও অডিট অর্ডারে কি লোগো বা পণ্য তালিকা আপলোড করতে হয়?',
          a_en: 'No. Advisory engagements (S01–S05) only collect your business context, goals, and review criteria.',
          a_bn: 'না। স্ট্র্যাটেজি ও অডিট (S01–S05) সেবায় কেবল আপনার ব্যবসার প্রেক্ষাপট ও লক্ষ্য প্রয়োজন।',
        },
      ],
    };
  }

  if (dept === 'D') {
    return {
      fit_en:
        'Ideal for fundraising startups, B2B agencies, and growing organizations preparing investor decks, company profiles, SOPs, or formal proposals.',
      fit_bn:
        'বিনিয়োগকারী পিচ ডেক, কোম্পানি প্রোফাইল, SOP বা বাণিজ্যিক প্রস্তাবনা প্রস্তুতকারী স্টার্টআপ ও প্রতিষ্ঠানের জন্য উপযোগী।',
      deliverables_en: [
        'Structured narrative architecture, slide/document hierarchy, and bilingual-ready copy alignment',
        'Clean editable + export-ready PDF/presentation deliverable package in Workspace Files',
      ],
      deliverables_bn: [
        'সুসংগঠিত ডকুমেন্ট/স্লাইড কাঠামো ও পেশাদার কর্পোরেট ভাষ্য',
        'ওয়ার্কস্পেস ফাইলে প্রিন্ট ও শেয়ার-উপযোগী চূড়ান্ত ডকুমেন্ট প্যাকেজ',
      ],
      revision_policy_en: baseZdbEn,
      revision_policy_bn: baseZdbBn,
      exclusions_en: [
        'Financial modeling audits, legal contract drafting, or external print production are outside standard doc scope unless explicitly quoted.',
      ],
      exclusions_bn: [
        'আইনি চুক্তিপত্র যাচাই বা প্রিন্টিং খরচ আলাদা কোটেশন ছাড়া অন্তর্ভুক্ত নয়।',
      ],
      required_inputs_en: [
        'Company facts, core offer summary, audience role (investors/clients/team)',
        'Key metrics, team highlights, or existing rough draft notes (no e-commerce SKUs needed)',
      ],
      required_inputs_bn: [
        'প্রতিষ্ঠানের মূল তথ্য, সেবার বিবরণ ও পাঠক শ্রেণি (বিনিয়োগকারী/গ্রাহক/টিম)',
        'প্রাথমিক তথ্য, মাইলফলক বা খসড়া নোট (ই-কমার্স পণ্য তালিকা প্রয়োজন নেই)',
      ],
      faqs: [
        {
          q_en: 'What should I submit for a Pitch Deck or Company Profile?',
          q_bn: 'পিচ ডেক বা কোম্পানি প্রোফাইলের জন্য কী কী তথ্য জমা দিতে হবে?',
          a_en: 'Share your company background, traction highlights, audience, and any existing outline in Workspace Assets — no product catalog setup is needed.',
          a_bn: 'আপনার প্রতিষ্ঠানের পটভূমি, মূল অর্জন ও খসড়া রূপরেখা ওয়ার্কস্পেসে শেয়ার করুন — ই-কমার্স পণ্য তালিকার প্রয়োজন নেই।',
        },
      ],
    };
  }

  if (dept === 'B') {
    return {
      fit_en:
        'Crafted for businesses building cohesive brand recognition across visual identity, packaging, social creatives, product visuals, and short video.',
      fit_bn:
        'দৃঢ় ব্র্যান্ড পরিচিতি, প্যাকেজিং, অ্যাড ক্রিয়েটিভ ও ভিজ্যুয়াল প্রোডাকশন গড়ে তুলতে চাওয়া ব্যবসার জন্য উপযোগী।',
      deliverables_en: [
        'Source design files, web/print exports, and clear usage specifications',
        'Consistent typography, color palette tokens, and campaign-ready formats',
      ],
      deliverables_bn: [
        'সোর্স ডিজাইন ফাইল, ওয়েব ও প্রিন্ট উপযোগী রপ্তানি ও ব্যবহার নির্দেশিকা',
        'সামঞ্জস্যপূর্ণ রঙ, টাইপোগ্রাফি ও ক্যাম্পেইন ফরম্যাট',
      ],
      revision_policy_en: baseZdbEn,
      revision_policy_bn: baseZdbBn,
      exclusions_en: [
        'Physical printing, courier shipping, paid stock fonts/footage, or studio photography venue fees are billed separately if required.',
      ],
      exclusions_bn: [
        'ভৌত প্রিন্টিং, পেইড স্টক ফন্ট/ফুটেজ বা স্টুডিও ভাড়া আলাদা খরচ হিসেবে গণ্য হবে।',
      ],
      required_inputs_en: [
        'Brand positioning notes, target audience, and visual style preferences',
        'Existing logo/product photos or packaging dimensions via Workspace Assets',
      ],
      required_inputs_bn: [
        'ব্র্যান্ডের অবস্থান, লক্ষ্য গ্রাহক ও ভিজ্যুয়াল পছন্দের বিবরণ',
        'বর্তমান লোগো, পণ্যের ছবি বা প্যাকেজিং মাপ (Workspace Assets-এ)',
      ],
      faqs: [
        {
          q_en: 'Are source files included upon final approval?',
          q_bn: 'চূড়ান্ত অনুমোদনের পর কি সোর্স ফাইল পাওয়া যাবে?',
          a_en: 'Yes — approved final deliverables include the agreed source and export formats inside your private Workspace Deliveries.',
          a_bn: 'হ্যাঁ — ডেলিভারি অনুমোদনের পর নির্ধারিত সোর্স ও এক্সপোর্ট ফরম্যাট আপনার প্রাইভেট ওয়ার্কস্পেসে যুক্ত হবে।',
        },
      ],
    };
  }

  if (dept === 'G') {
    return {
      fit_en:
        'For brands scaling customer acquisition, conversion tracking accuracy (GA4 / Meta Pixel / CAPI), technical SEO, or campaign performance.',
      fit_bn:
        'ক্রেতা বৃদ্ধি, নির্ভুল ট্র্যাকিং (GA4 / Meta Pixel / CAPI), টেকনিক্যাল SEO বা বিজ্ঞাপন ফলাফল বাড়াতে চাওয়া ব্যবসার জন্য।',
      deliverables_en: [
        'Clean pixel/CAPI, analytics tagging, or SEO/campaign configuration mapped to measurable KPIs',
        'Verification report and event/channel handover checklist in Workspace Deliveries',
      ],
      deliverables_bn: [
        'নির্ভুল পিক্সেল/CAPI, অ্যানালিটিক্স ট্যাগিং অথবা SEO/ক্যাম্পেইন কনফিগারেশন',
        'যাচাইকৃত টেস্ট রিপোর্ট ও হস্তান্তর চেকলিস্ট',
      ],
      revision_policy_en: baseZdbEn,
      revision_policy_bn: baseZdbBn,
      exclusions_en: [
        'Paid media ad spend (Meta, Google, TikTok) is paid directly by the client to ad platforms; agency fees exclude ad credit.',
        'Third-party ad account bans or verification holds depend on platform policies.',
      ],
      exclusions_bn: [
        'বিজ্ঞাপনের মূল বাজেট (Meta/Google) ক্লায়েন্ট সরাসরি প্ল্যাটফর্মে পরিশোধ করবেন; এটি সেবামূল্যের বাইরে।',
        'অ্যাড অ্যাকাউন্ট অনুমোদন তৃতীয় পক্ষের প্ল্যাটফর্ম নীতির অধীন।',
      ],
      required_inputs_en: [
        'Domain URL, target audience/geo, and primary conversion events',
        'Role-based partner/manager access invite details (never share raw login passwords or OTPs)',
      ],
      required_inputs_bn: [
        'ডোমেইন URL, লক্ষ্য বাজার ও মূল কনভার্সন ইভেন্ট তালিকা',
        'অ্যাড অ্যাকাউন্ট/ট্যাগ ম্যানেজার পার্টনার অ্যাক্সেস (কখনোই পাসওয়ার্ড বা ওটিপি শেয়ার করবেন না)',
      ],
      faqs: [
        {
          q_en: 'Is Meta or Google ad spend included in the service price?',
          q_bn: 'Meta বা Google বিজ্ঞাপনের টাকা কি এই সেবার দামের ভেতর অন্তর্ভুক্ত?',
          a_en: 'No. Ad platform media budgets are external pass-through expenses paid directly on your ad account.',
          a_bn: 'না। বিজ্ঞাপনের মিডিয়া খরচ সম্পূর্ণ আলাদা এবং আপনার নিজস্ব অ্যাড অ্যাকাউন্ট থেকে পরিশোধযোগ্য।',
        },
      ],
    };
  }

  // Departments T (SaaS & Product Engineering) & A (Artificial & Synthetic Intelligence)
  return {
    fit_en:
      'Engineered for teams launching custom SaaS MVPs, internal portals, ERP workflows, or governed Synthetic Intelligence automations.',
    fit_bn:
      'কাস্টম SaaS MVP, ক্লায়েন্ট পোর্টাল, ERP ওয়ার্কফ্লো বা নিয়ন্ত্রিত সিন্থেটিক ইন্টেলিজেন্স অটোমেশন নির্মাণের জন্য উপযোগী।',
    deliverables_en: [
      'Modular engineering or workflow implementation scoped cleanly around acceptance criteria',
      'Architecture documentation, security checks, and private build handover in Workspace',
    ],
    deliverables_bn: [
      'সুনির্দিষ্ট গ্রহণযোগ্যতা শর্ত অনুযায়ী নির্মিত মডিউল বা অটোমেশন ওয়ার্কফ্লো',
      'আর্কিটেকচার নোট, নিরাপত্তা যাচাই ও প্রাইভেট ডেলিভারি হস্তান্তর',
    ],
    revision_policy_en: baseZdbEn,
    revision_policy_bn: baseZdbBn,
    exclusions_en: [
      'Cloud hosting, database tiers, and external LLM/WhatsApp/SMS API usage tokens remain client-owned pass-through accounts.',
      'Post-launch feature additions beyond agreed acceptance criteria require a separate scoped quote.',
    ],
    exclusions_bn: [
      'ক্লাউড হোস্টিং, ডেটাবেস ও তৃতীয় পক্ষের API/WhatsApp টোকেন খরচ আলাদা।',
      'নির্ধারিত স্কোপের বাইরের নতুন ফিচারের জন্য পৃথক কোটেশন প্রয়োজন হবে।',
    ],
    required_inputs_en: [
      'Core workflow goals, user roles, and system acceptance boundaries',
      'Reference docs, existing API endpoints, or sample inputs (never share secrets or production keys in briefs)',
    ],
    required_inputs_bn: [
      'মূল ওয়ার্কফ্লো লক্ষ্য, ইউজার রোল ও গ্রহণযোগ্যতা শর্তাবলী',
      'রেফারেন্স ডকুমেন্ট বা এপিআই তথ্য (কখনোই প্রোডাকশন কী বা পাসওয়ার্ড লিখবেন না)',
    ],
    faqs: [
      {
        q_en: 'Are third-party API keys or cloud bills stored inside the brief?',
        q_bn: 'তৃতীয় পক্ষের এপিআই কী বা পাসওয়ার্ড কি ব্রিফে দিতে হবে?',
        a_en: 'Never paste API secrets, passwords, or OTPs into briefs. Secure credential handoff is coordinated strictly after order verification.',
        a_bn: 'কখনোই ব্রিফে পাসওয়ার্ড, ওটিপি বা গোপন কী লিখবেন না। যাচাইকৃত অর্ডারের পর নিরাপদ পদ্ধতিতে অ্যাক্সেস সমন্বয় করা হয়।',
      },
    ],
  };
}

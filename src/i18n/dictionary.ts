import type { Locale, OrderState, PaymentState, PricingMode, QuoteState, SubscriptionState } from '../domain/types';

export interface Dictionary {
  brandName: string;
  tagline: string;
  promise: string;
  signature: string;
  marketStrategy: string;
  heroEyebrow: string;
  heroHeadline: string;
  heroSubcopy: string;
  primaryCta: string;
  secondaryCta: string;
  tryPreviewCta: string;
  demoBannerTitle: string;
  demoBannerDesc: string;
  nav: {
    services: string;
    solutions: string;
    plans: string;
    search: string;
    preview: string;
    cart: string;
    signIn: string;
    workspace: string;
    admin: string;
  };
  outcomes: {
    heading: string;
    subheading: string;
    items: Array<{
      id: string;
      title: string;
      subtitle: string;
      deptId: string;
      query: string;
    }>;
  };
  departmentsSection: {
    heading: string;
    subheading: string;
    servicesUnit: string;
    exploreDept: string;
  };
  processSection: {
    heading: string;
    subheading: string;
    steps: Array<{ num: string; title: string; desc: string }>;
  };
  trustSection: {
    heading: string;
    subheading: string;
    points: Array<{ title: string; desc: string }>;
    faqHeading: string;
    faqs: Array<{ q: string; a: string }>;
  };
  marketplace: {
    title: string;
    subtitle: string;
    allDepartments: string;
    addonsAvailable: string;
    viewService: string;
    draftNotice: string;
    pilotNotice: string;
    emptyResult: string;
    searchPlaceholder: string;
    searchButton: string;
  };
  serviceDetail: {
    backToCatalog: string;
    scopeTitle: string;
    ratesTitle: string;
    addonsTitle: string;
    configuratorTitle: string;
    demoModeToggle: string;
    demoModeDesc: string;
    illustrativeWarning: string;
    quantityLabel: string;
    includedAllowance: string;
    billableQty: string;
    addToCart: string;
    requestQuote: string;
    rateLockedMsg: string;
    noAddons: string;
    selectRatePrompt: string;
  };
  cart: {
    title: string;
    emptyTitle: string;
    emptyDesc: string;
    browseServices: string;
    oneTimeTotal: string;
    monthlyTotal: string;
    externalCosts: string;
    taxLabel: string;
    proceedCheckout: string;
    submitQuote: string;
    refreshPrices: string;
    staleWarning: string;
    remove: string;
  };
  checkout: {
    title: string;
    signInRequiredTitle: string;
    signInRequiredDesc: string;
    goToLogin: string;
    briefLabel: string;
    briefPlaceholder: string;
    policyConsentLabel: string;
    createOrderBtn: string;
    offlineBlocked: string;
    paymentTitle: string;
    paymentSubtitle: string;
    nonScannableQrLabel: string;
    methodLabel: string;
    referenceLabel: string;
    referencePlaceholder: string;
    amountLabel: string;
    proofLabel: string;
    submitPaymentBtn: string;
    pendingTitle: string;
    pendingDesc: string;
    goToWorkspaceOrder: string;
  };
  workspace: {
    title: string;
    overview: string;
    business: string;
    products: string;
    assets: string;
    orders: string;
    subscriptions: string;
    billing: string;
    files: string;
    support: string;
    notifications: string;
    signOut: string;
  };
  admin: {
    title: string;
    overview: string;
    orders: string;
    payments: string;
    customers: string;
    catalog: string;
    prices: string;
    plans: string;
    content: string;
    deliveries: string;
    subscriptions: string;
    settings: string;
    audit: string;
    demoRoleBanner: string;
  };
  pwa: {
    installBtn: string;
    iosInstallBtn: string;
    iosTitle: string;
    iosSteps: string;
    close: string;
    offlineBanner: string;
  };
  common: {
    loading: string;
    retry: string;
    save: string;
    cancel: string;
    reset: string;
    back: string;
    status: string;
    actions: string;
    demoBadge: string;
    notFoundTitle: string;
    notFoundDesc: string;
    goHome: string;
    lightTheme: string;
    darkTheme: string;
    skipToContent: string;
  };
  modes: Record<PricingMode, string>;
  orderStates: Record<OrderState, string>;
  paymentStates: Record<PaymentState, string>;
  quoteStates: Record<QuoteState, string>;
  subscriptionStates: Record<SubscriptionState, string>;
}

export const DICTIONARIES: Record<Locale, Dictionary> = {
  bn: {
    brandName: 'MeticulouSaaS IT',
    tagline: 'Every Digital Need. One Intelligent Solution.',
    promise: 'বিশেষজ্ঞের সমাধান। দ্রুত বাস্তবায়ন। পরিমাপযোগ্য মূল্য।',
    signature: 'Powered by Synthetic Intelligence',
    marketStrategy: 'বাংলাদেশ প্রথম। ডিজাইনে বৈশ্বিক।',
    heroEyebrow: 'SI-চালিত ডিজিটাল সল্যুশন প্ল্যাটফর্ম ও SaaS এজেন্সি',
    heroHeadline: 'ব্যবসার ডিজিটাল প্রয়োজন? সমাধান এক জায়গায়।',
    heroSubcopy:
      'ওয়েবসাইট, ব্র্যান্ডিং, সফটওয়্যার ও গ্রোথ মার্কেটিং — নির্ধারিত স্কোপ, স্বচ্ছ অর্ডার ও ম্যানুয়াল বিশেষজ্ঞ ডেলিভারি।',
    primaryCta: 'আপনার প্রয়োজন বলুন',
    secondaryCta: 'সেবাগুলো দেখুন',
    tryPreviewCta: 'LaunchSite প্রিভিউ দেখুন',
    demoBannerTitle: 'ডেভেলপমেন্ট ডেমো প্রিভিউ (ব্যাকএন্ড সংযুক্ত নয়)',
    demoBannerDesc:
      'সকল ক্যাটালগ দর বর্তমানে খসড়া (অকার্যকর)। ডেমো অর্ডার ও চেকআউট শুধুমাত্র সিন্থেটিক ফিক্সচার ব্যবহার করে — কোনো বাস্তব পেমেন্ট বা লাইভ সাইট প্রকাশিত হয় না।',
    nav: {
      services: 'সেবাসমূহ',
      solutions: 'প্যাকেজ',
      plans: 'প্ল্যান',
      search: 'খুঁজুন',
      preview: 'প্রিভিউ',
      cart: 'কার্ট',
      signIn: 'সাইন ইন',
      workspace: 'ওয়ার্কস্পেস',
      admin: 'ফাউন্ডার কনসোল',
    },
    outcomes: {
      heading: 'ফলাফলভিত্তিক ডিজিটাল সমাধান',
      subheading: 'আপনার ব্যবসায়িক লক্ষ্য অনুযায়ী সরাসরি বিভাগ ও সেবাসমূহ অন্বেষণ করুন।',
      items: [
        {
          id: 'build',
          title: 'Build · সফটওয়্যার ও MVP তৈরি',
          subtitle: 'কাস্টম সফটওয়্যার, ক্লায়েন্ট পোর্টাল ও ড্যাশবোর্ড।',
          deptId: 'T',
          query: 'SaaS',
        },
        {
          id: 'launch',
          title: 'Launch · দ্রুত স্টোরফ্রন্ট ও ওয়েবসাইট',
          subtitle: 'LaunchSite, বিজনেস ওয়েবসাইট ও বুকিং ফ্লো।',
          deptId: 'W',
          query: 'LaunchSite',
        },
        {
          id: 'create',
          title: 'Create · ব্র্যান্ড ও ভিজ্যুয়াল প্রোডাকশন',
          subtitle: 'লোগো, প্যাকেজিং, বিজ্ঞাপন ডিজাইন ও প্রোডাক্ট ভিজ্যুয়াল।',
          deptId: 'B',
          query: 'Brand',
        },
        {
          id: 'automate',
          title: 'Automate · SI অটোমেশন ও CRM',
          subtitle: 'চ্যাটবট, ওয়ার্কফ্লো অটোমেশন ও লিড পাইপলাইন।',
          deptId: 'A',
          query: 'Automation',
        },
        {
          id: 'grow',
          title: 'Grow · মার্কেটিং ও ট্র্যাকিং',
          subtitle: 'ক্যাম্পেইন লঞ্চ, মেটা পিক্সেল, GA4 ও SEO।',
          deptId: 'G',
          query: 'Tracking',
        },
        {
          id: 'scale',
          title: 'Scale · কৌশল ও ডকুমেন্টেশন',
          subtitle: 'পিচ ডেক, কোম্পানি প্রোফাইল, SOP ও গ্রোথ অডিট।',
          deptId: 'D',
          query: 'Pitch',
        },
      ],
    },
    departmentsSection: {
      heading: '৭টি বিভাগ · ৩৯টি মূল সেবা পরিবার',
      subheading: 'প্রতিটি সেবার অনুমোদিত স্কোপ, সামঞ্জস্যপূর্ণ অ্যাড-অন এবং কোটেশন অপশন দেখুন।',
      servicesUnit: 'টি সেবা',
      exploreDept: 'বিভাগ দেখুন',
    },
    processSection: {
      heading: 'স্বচ্ছ ও বিশেষজ্ঞ-চালিত বাস্তবায়ন প্রক্রিয়া',
      subheading: 'কোনো ভুয়া কাউন্টডাউন বা কৃত্রিম স্ট্যাটাস নয় — প্রতিটি ধাপ ফাউন্ডার দ্বারা ম্যানুয়ালি যাচাইকৃত ও পরিচালিত।',
      steps: [
        { num: '০১', title: 'Discover · লক্ষ্য নির্ধারণ', desc: 'সঠিক সেবা বা সমাধান প্যাকেজ খুঁজে নিন।' },
        { num: '০২', title: 'Scope · স্কোপ ও দর যাচাই', desc: 'অন্তর্ভুক্ত পরিমাণ ও অ্যাড-অন অনুযায়ী হিসাব দেখুন।' },
        { num: '০৩', title: 'Order · অর্ডার ও ম্যানুয়াল পেমেন্ট', desc: 'নীতিমালা সম্মতিসহ অর্ডার ও পেমেন্ট রেফারেন্স জমা দিন।' },
        { num: '০৪', title: 'Execute · বিশেষজ্ঞ বাস্তবায়ন', desc: 'যাচাইকৃত পেমেন্টের পর মানব ও SI কর্মপ্রবাহ শুরু হয়।' },
        { num: '০৫', title: 'Review · ডেলিভারি রিভিউ', desc: 'ফাইল যাচাই করুন এবং প্রয়োজনে রিভিশন নিন।' },
        { num: '০৬', title: 'Scale · পরবর্তী ধাপ ও সহায়তা', desc: 'মাসিক মেইনটেন্যান্স ও পরবর্তী উন্নয়ন।' },
      ],
    },
    trustSection: {
      heading: 'সুস্পষ্ট স্কোপ ও দায়বদ্ধতা',
      subheading: 'যাচাইকৃত ফলাফল ছাড়া কোনো অতিরঞ্জিত দাবি বা অবাস্তব প্রতিশ্রুতি দেওয়া হয় না।',
      points: [
        {
          title: 'অনুমোদিত স্কোপভিত্তিক মূল্য',
          desc: 'উৎস ক্যাটালগের ১৪৫টি রেট সারির প্রতিটি বর্তমানে খসড়া অবস্থায় রয়েছে। শুধুমাত্র ফাউন্ডার অনুমোদিত রেটই সরাসরি চেকআউট করা যায়।',
        },
        {
          title: 'ম্যানুয়াল পেমেন্ট যাচাই ও একক রসিদ',
          desc: 'bKash, Nagad, upay, Rocket বা Pathao Pay QR রেফারেন্স জমার পর ফাউন্ডার লেজার যাচাই করলে তবেই রসিদ ইস্যু হয়।',
        },
        {
          title: 'আলাদা অ্যাকাউন্ট ও প্রাইভেট ডেলিভারি',
          desc: 'প্রতিটি গ্রাহকের ব্যবসার তথ্য, অর্ডার ও ডেলিভারি ফাইল সম্পূর্ণ আলাদা রাখা হয় এবং প্রোডাকশনে সাইনড ডাউনলোড ব্যবহৃত হবে।',
        },
      ],
      faqHeading: 'সচরাচর জিজ্ঞাসা',
      faqs: [
        {
          q: 'কেন ক্যাটালগের মূল দরগুলো এখন "দর অনুমোদনাধীন" দেখাচ্ছে?',
          a: 'সোর্স প্রাইস বুকের ১৪৫টি সারির সবই বর্তমানে খসড়া (PRE_RELEASE বা PILOT_GATE)। চূড়ান্ত ফাউন্ডার অনুমোদনের আগে এগুলো দিয়ে সরাসরি অর্ডার নেওয়া হয় না। কনফিগারেটর ও চেকআউট পরীক্ষা করার জন্য স্পষ্টভাবে চিহ্নিত DEMO- সিন্থেটিক রেট দেওয়া হয়েছে।',
        },
        {
          q: 'পেমেন্ট রেফারেন্স জমা দেওয়ার পরই কি রসিদ পাওয়া যাবে?',
          a: 'না। পেমেন্ট জমা দেওয়ার পর অর্ডার "পেমেন্ট পর্যালোচনা" অবস্থায় থাকে। ফাউন্ডার অ্যাডমিন ম্যানুয়াল লেজার যাচাই করে অনুমোদন দেওয়ার পরই একক রসিদ ইস্যু হয়।',
        },
        {
          q: 'LaunchSite প্রিভিউ দিয়ে কি এখনই লাইভ ওয়েবসাইট প্রকাশ করা যাবে?',
          a: 'না। LaunchSite প্রিভিউ শুধুমাত্র ব্রাউজারে স্থানীয় টেমপ্লেট দেখার ও কাস্টমাইজ করার একটি নমুনা পরিবেশ। লাইভ প্রকাশের জন্য অনুমোদিত অর্ডার প্রয়োজন।',
        },
      ],
    },
    marketplace: {
      title: 'সেবা মার্কেটপ্লেস',
      subtitle: '৭টি বিভাগ এবং ৩৯টি মূল ডিজিটাল সমাধান পরিবার — প্রতিটি সেবার স্কোপ ও সামঞ্জস্যপূর্ণ অ্যাড-অন দেখুন।',
      allDepartments: 'সকল বিভাগ',
      addonsAvailable: 'টি অ্যাড-অন',
      viewService: 'বিস্তারিত ও কনফিগার',
      draftNotice: 'খসড়া (PRE_RELEASE)',
      pilotNotice: 'পাইলট গেট (PILOT_GATE)',
      emptyResult: 'আপনার অনুসন্ধানের সাথে মিলে এমন কোনো সেবা পাওয়া যায়নি।',
      searchPlaceholder: 'সেবা, কোড (যেমন W03, LaunchSite, Pitch) বা কীওয়ার্ড লিখুন...',
      searchButton: 'খুঁজুন',
    },
    serviceDetail: {
      backToCatalog: 'সব সেবায় ফিরে যান',
      scopeTitle: 'মূল সেবা পরিবার ও স্কোপ',
      ratesTitle: 'উপলব্ধ রেট অপশনসমূহ',
      addonsTitle: 'সামঞ্জস্যপূর্ণ অ্যাড-অনসমূহ',
      configuratorTitle: 'ইন্টারেক্টিভ কনফিগারেটর ও মূল্য হিসাব',
      demoModeToggle: 'ডেমো সিন্থেটিক মূল্য প্রিভিউ চালু করুন',
      demoModeDesc: 'প্রকৃত উৎস রেট লক রয়েছে। কনফিগারেটর ও চেকআউট পরীক্ষা করতে পরীক্ষামূলক DEMO- রেট ব্যবহার করুন।',
      illustrativeWarning: 'উদাহরণস্বরূপ সিন্থেটিক মূল্য — প্রকৃত বাণিজ্যিক অফার নয়',
      quantityLabel: 'পরিমাণ',
      includedAllowance: 'অন্তর্ভুক্ত সীমা',
      billableQty: 'বিলযোগ্য পরিমাণ',
      addToCart: 'কার্টে যোগ করুন',
      requestQuote: 'কোটেশন অনুরোধ করুন',
      rateLockedMsg: 'এই উৎস রেটটি অনুমোদিত নয় — শুধুমাত্র কোটেশন অনুরোধ করা যাবে।',
      noAddons: 'এই সেবার জন্য কোনো অ্যাড-অন নির্ধারিত নেই।',
      selectRatePrompt: 'শুরু করতে বাম দিক থেকে একটি রেট অপশন বা ডেমো ফিক্সচার নির্বাচন করুন।',
    },
    cart: {
      title: 'কার্ট ও কোটেশন সারাংশ',
      emptyTitle: 'আপনার কার্ট বর্তমানে খালি',
      emptyDesc: 'মার্কেটপ্লেস থেকে একটি সেবা কনফিগার করুন বা LaunchSite ডেমো ফিক্সচার যোগ করুন।',
      browseServices: 'সেবা দেখুন',
      oneTimeTotal: 'এককালীন মোট',
      monthlyTotal: 'মাসিক পুনরাবৃত্তি মোট',
      externalCosts: 'বাহ্যিক খরচ',
      taxLabel: 'কর',
      proceedCheckout: 'চেকআউটে যান',
      submitQuote: 'কোটেশন অনুরোধ জমা দিন',
      refreshPrices: 'মূল্য রিফ্রেশ করুন',
      staleWarning: 'কার্টের এক বা একাধিক আইটেমের মূল্য সংস্করণ পরিবর্তিত হয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।',
      remove: 'সরান',
    },
    checkout: {
      title: 'ডেমো চেকআউট ও নীতিমালা সম্মতি',
      signInRequiredTitle: 'চেকআউটের জন্য সাইন ইন প্রয়োজন',
      signInRequiredDesc: 'আপনার কার্ট সংরক্ষিত আছে। অর্ডার তৈরি করতে অনুগ্রহ করে আপনার গ্রাহক অ্যাকাউন্টে সাইন ইন করুন।',
      goToLogin: 'সাইন ইন পেজে যান',
      briefLabel: 'প্রজেক্ট সংক্ষিপ্ত বিবরণ ও প্রয়োজনীয়তা',
      briefPlaceholder: 'আপনার ব্যবসা ও প্রত্যাশিত ফলাফল সম্পর্কে সংক্ষেপে লিখুন...',
      policyConsentLabel: 'আমি MeticulouSaaS IT-এর সার্বজনীন সেবা নীতিমালা এবং নির্দিষ্ট অর্ডার স্কোপ ও ম্যানুয়াল পেমেন্ট যাচাই শর্তাবলী পড়েছি এবং সম্মতি দিচ্ছি।',
      createOrderBtn: 'অর্ডার তৈরি করুন ও পেমেন্ট ধাপে যান',
      offlineBlocked: 'আপনি বর্তমানে অফলাইনে আছেন। অফলাইন অবস্থায় চেকআউট ও পেমেন্ট জমা বন্ধ থাকে।',
      paymentTitle: 'ম্যানুয়াল পেমেন্ট রেফারেন্স জমা (ডেমো)',
      paymentSubtitle: 'গুরুত্বপূর্ণ: এখানে কোনো বাস্তব ওয়ালেট নম্বর, লাইভ QR বা পেমেন্ট গেটওয়ে সংযুক্ত নয়। শুধুমাত্র পরীক্ষামূলক রেফারেন্স দিন।',
      nonScannableQrLabel: 'স্ক্যান-অযোগ্য ডেমো QR প্লেসহোল্ডার (বাস্তব পেমেন্টের জন্য নয়)',
      methodLabel: 'পেমেন্ট মাধ্যম নির্বাচন করুন',
      referenceLabel: 'ট্রানজেকশন রেফারেন্স / TrxID',
      referencePlaceholder: 'যেমন: DEMO-TRX-9021',
      amountLabel: 'জমাকৃত টাকার পরিমাণ (BDT)',
      proofLabel: 'ঐচ্ছিক প্রমাণ ফাইলের নাম (শুধুমাত্র মেটাডাটা প্রিভিউ)',
      submitPaymentBtn: 'ম্যানুয়াল পেমেন্ট জমা দিন',
      pendingTitle: 'পেমেন্ট পর্যালোচনায় রয়েছে — রসিদ এখনো ইস্যু হয়নি',
      pendingDesc:
        'আপনার রেফারেন্স জমা হয়েছে। ফাউন্ডার অ্যাডমিন কনসোল থেকে ম্যানুয়াল যাচাই সম্পন্ন না হওয়া পর্যন্ত অর্ডার CONFIRMED হবে না এবং রসিদ তৈরি হবে না।',
      goToWorkspaceOrder: 'ওয়ার্কস্পেসে অর্ডার দেখুন',
    },
    workspace: {
      title: 'গ্রাহক ওয়ার্কস্পেস',
      overview: 'সংক্ষিপ্ত বিবরণ',
      business: 'ব্যবসার প্রোফাইল',
      products: 'পণ্য তালিকা',
      assets: 'ব্র্যান্ড অ্যাসেট',
      orders: 'অর্ডারসমূহ',
      subscriptions: 'সাবস্ক্রিপশন',
      billing: 'বিলিং ও রসিদ',
      files: 'ডেলিভারি ফাইল',
      support: 'সাপোর্ট ইনবক্স',
      notifications: 'বিজ্ঞপ্তি',
      signOut: 'সাইন আউট',
    },
    admin: {
      title: 'ফাউন্ডার অ্যাডমিন কনসোল',
      overview: 'কার্যক্রমের সারাংশ',
      orders: 'অর্ডার কিউ',
      payments: 'পেমেন্ট যাচাই',
      customers: 'গ্রাহক তালিকা',
      catalog: 'ক্যাটালগ খসড়া',
      prices: 'দর ও রেট',
      plans: 'ম্যানেজড প্ল্যান',
      content: 'হোমপেজ কনটেন্ট',
      deliveries: 'ডেলিভারি প্রকাশ',
      subscriptions: 'সাবস্ক্রিপশন সক্রিয়করণ',
      settings: 'পেমেন্ট ও নীতিমালা',
      audit: 'অডিট লগ',
      demoRoleBanner: 'একক-ফাউন্ডার ডেমো অ্যাডমিন মোড — প্রোডাকশনে MFA ও সার্ভার-সাইড RLS প্রযোজ্য হবে।',
    },
    pwa: {
      installBtn: 'অ্যাপ ইনস্টল করুন',
      iosInstallBtn: 'iOS-এ ইনস্টল নির্দেশিকা',
      iosTitle: 'iPhone বা iPad-এ ইনস্টল করুন',
      iosSteps: '১. Safari ব্রাউজারের Share বোতামে ট্যাপ করুন। ২. নিচে স্ক্রল করে "Add to Home Screen" নির্বাচন করুন।',
      close: 'বন্ধ করুন',
      offlineBanner: 'অফলাইন মোড — শুধুমাত্র ক্যাশকৃত পাবলিক পৃষ্ঠা দেখানো হচ্ছে। চেকআউট বন্ধ রয়েছে।',
    },
    common: {
      loading: 'লোড হচ্ছে...',
      retry: 'আবার চেষ্টা করুন',
      save: 'সংরক্ষণ করুন',
      cancel: 'বাতিল',
      reset: 'রিসেট',
      back: 'ফিরে যান',
      status: 'অবস্থা',
      actions: 'কার্যক্রম',
      demoBadge: 'ডেমো মোড',
      notFoundTitle: 'পৃষ্ঠাটি পাওয়া যায়নি',
      notFoundDesc: 'আপনি যে ঠিকানাটি খুঁজছেন তা অনুপলব্ধ বা অপসারিত হয়েছে।',
      goHome: 'মূল পাতায় যান',
      lightTheme: 'হালকা থিম',
      darkTheme: 'অবসিডিয়ান থিম',
      skipToContent: 'মূল বিষয়বস্তুতে যান',
    },
    modes: {
      fixed: 'নির্ধারিত (Fixed)',
      unit: 'একক ভিত্তিক (Unit)',
      hourly: 'ঘণ্টাভিত্তিক (Hourly)',
      from: 'প্রারম্ভিক দর (From)',
      quote: 'কোটেশন সাপেক্ষ (Quote)',
      linked: 'মূল হারের সাথে যুক্ত (Linked)',
      pass_through: 'প্রকৃত লাইসেন্স খরচ (Pass-through)',
    },
    orderStates: {
      DRAFT: 'খসড়া',
      AWAITING_PAYMENT: 'পেমেন্টের অপেক্ষায়',
      PAYMENT_REVIEW: 'পেমেন্ট পর্যালোচনায়',
      CONFIRMED: 'নিশ্চিতকৃত',
      IN_PROGRESS: 'কাজ চলমান',
      CLIENT_REVIEW: 'ক্লায়েন্ট রিভিউ',
      REVISION_REQUESTED: 'রিভিশন অনুরোধকৃত',
      COMPLETED: 'সম্পন্ন',
      CANCELLED: 'বাতিল',
    },
    paymentStates: {
      SUBMITTED: 'জমাকৃত',
      UNDER_REVIEW: 'পর্যালোচনায়',
      VERIFIED: 'যাচাইকৃত',
      REJECTED: 'প্রত্যাখ্যাত',
      PARTIALLY_REFUNDED: 'আংশিক ফেরতকৃত',
      REFUNDED: 'ফেরতকৃত',
    },
    quoteStates: {
      REQUESTED: 'অনুরোধকৃত',
      OFFERED: 'অফারকৃত',
      ACCEPTED: 'গৃহীত',
      EXPIRED: 'মেয়াদোত্তীর্ণ',
    },
    subscriptionStates: {
      PENDING: 'অপেক্ষমাণ',
      ACTIVE: 'সক্রিয়',
      EXPIRED: 'মেয়াদোত্তীর্ণ',
      CANCELLED: 'বাতিল',
    },
  },
  en: {
    brandName: 'MeticulouSaaS IT',
    tagline: 'Every Digital Need. One Intelligent Solution.',
    promise: 'Expert Solutions. Faster Execution. Measurable Value.',
    signature: 'Powered by Synthetic Intelligence',
    marketStrategy: 'Bangladesh First. Global by Design.',
    heroEyebrow: 'SI-Powered Digital Solutions Platform & SaaS Agency',
    heroHeadline: 'Every digital need. One intelligent solution.',
    heroSubcopy:
      'Build, launch, and grow with expert-led digital execution — defined scope, transparent orders, and manual verification.',
    primaryCta: 'Start a Project',
    secondaryCta: 'Explore Services',
    tryPreviewCta: 'Try LaunchSite Preview',
    demoBannerTitle: 'Development Demo Preview (Backend Integration Pending)',
    demoBannerDesc:
      'All 145 canonical source rates remain draft/inactive. Checkout and workspace flows use clearly labeled synthetic DEMO fixtures only — no real payments or live site publishing.',
    nav: {
      services: 'Services',
      solutions: 'Solutions',
      plans: 'Plans',
      search: 'Search',
      preview: 'Preview',
      cart: 'Cart',
      signIn: 'Sign In',
      workspace: 'Workspace',
      admin: 'Founder Console',
    },
    outcomes: {
      heading: 'Outcome-Led Digital Capabilities',
      subheading: 'Navigate directly to the department or service family aligned with your business goal.',
      items: [
        {
          id: 'build',
          title: 'Build · Software & MVP Engineering',
          subtitle: 'Custom software, client portals, APIs, and business dashboards.',
          deptId: 'T',
          query: 'SaaS',
        },
        {
          id: 'launch',
          title: 'Launch · Web & Digital Storefronts',
          subtitle: 'LaunchSite starter stores, business sites, and booking pages.',
          deptId: 'W',
          query: 'LaunchSite',
        },
        {
          id: 'create',
          title: 'Create · Brand & Creative Production',
          subtitle: 'Visual identity, packaging, ad creatives, product imaging, and video.',
          deptId: 'B',
          query: 'Brand',
        },
        {
          id: 'automate',
          title: 'Automate · SI Workflows & CRM',
          subtitle: 'AI assistants, WhatsApp enquiry flows, and sales pipeline automation.',
          deptId: 'A',
          query: 'Automation',
        },
        {
          id: 'grow',
          title: 'Grow · Acquisition & Analytics',
          subtitle: 'Campaign setup, Meta Pixel, GA4/GTM, and conversion audits.',
          deptId: 'G',
          query: 'Tracking',
        },
        {
          id: 'scale',
          title: 'Scale · Strategy & Documentation',
          subtitle: 'Investor pitch decks, company profiles, SOP knowledge bases, and audits.',
          deptId: 'D',
          query: 'Pitch',
        },
      ],
    },
    departmentsSection: {
      heading: '7 Departments · 39 Core Service Families',
      subheading: 'Inspect source-backed scope boundaries, compatible add-ons, and quote options across every capability.',
      servicesUnit: 'services',
      exploreDept: 'Open Department',
    },
    processSection: {
      heading: 'Expert-Led Manual Delivery Process',
      subheading: 'No simulated progress bars or fake countdowns — every milestone and payment is verified by the founder.',
      steps: [
        { num: '01', title: 'Discover', desc: 'Identify your goal and matching service family.' },
        { num: '02', title: 'Scope', desc: 'Configure quantities, compatible add-ons, and boundaries.' },
        { num: '03', title: 'Order', desc: 'Acknowledge terms and submit manual payment reference.' },
        { num: '04', title: 'Execute', desc: 'Human + SI workflows begin after ledger verification.' },
        { num: '05', title: 'Review', desc: 'Inspect published deliverables and request scoped revisions.' },
        { num: '06', title: 'Scale', desc: 'Optional monthly care plans and next outcomes.' },
      ],
    },
    trustSection: {
      heading: 'Scoped Clarity & Operational Accountability',
      subheading: 'Zero fabricated testimonials, partner claims, or unverified metrics.',
      points: [
        {
          title: 'Approval-Controlled Commercial Catalog',
          desc: 'All 145 canonical rate options remain PRE_RELEASE or PILOT_GATE until explicit founder approval. Instant checkout is restricted to approved fixed/unit/hourly fixtures.',
        },
        {
          title: 'Manual Wallet Verification & Single Receipt',
          desc: 'Submitting a bKash, Nagad, upay, Rocket, or Pathao Pay reference enters review. One watermarked receipt is issued only after founder verification.',
        },
        {
          title: 'Tenant Isolation & Private Delivery',
          desc: 'Each customer owns one isolated business workspace; deliverable files remain private until published and authorized.',
        },
      ],
      faqHeading: 'Frequently Asked Questions',
      faqs: [
        {
          q: 'Why do canonical catalog items show "Pending approval" instead of prices?',
          a: 'All 145 rows from the Financial Price Book are currently PRE_RELEASE or PILOT_GATE with null public prices. You can toggle the clearly labeled synthetic DEMO- mode inside the configurator or test checkout with the test-only approved fixture.',
        },
        {
          q: 'Does submitting a payment reference immediately confirm my order?',
          a: 'No. Payment submission moves the order to PAYMENT_REVIEW. A receipt and CONFIRMED status are created only after founder admin verification.',
        },
        {
          q: 'Does the LaunchSite preview publish a live website?',
          a: 'No. The LaunchSite brand preview runs strictly with local template state in your browser to demonstrate layout and product setup.',
        },
      ],
    },
    marketplace: {
      title: 'Service Marketplace',
      subtitle: '7 departments and 39 service families with transparent scope definitions and compatible add-on rules.',
      allDepartments: 'All Departments',
      addonsAvailable: 'add-ons',
      viewService: 'Configure Service',
      draftNotice: 'PRE_RELEASE',
      pilotNotice: 'PILOT_GATE',
      emptyResult: 'No services matched your filter or keyword search.',
      searchPlaceholder: 'Search by service name, code (e.g. W03, LaunchSite, Pitch)...',
      searchButton: 'Search',
    },
    serviceDetail: {
      backToCatalog: 'Back to all services',
      scopeTitle: 'Service Family Scope',
      ratesTitle: 'Rate Options',
      addonsTitle: 'Compatible Add-ons',
      configuratorTitle: 'Service Configurator & Breakdown',
      demoModeToggle: 'Enable Synthetic DEMO- Rate Preview',
      demoModeDesc: 'Canonical source rates are locked. Toggle synthetic DEMO- rates to test quantity math, add-ons, and demo checkout.',
      illustrativeWarning: 'Illustrative synthetic price — not a real commercial offer',
      quantityLabel: 'Requested Quantity',
      includedAllowance: 'Included Allowance',
      billableQty: 'Billable Quantity',
      addToCart: 'Add to Cart',
      requestQuote: 'Request a Quote',
      rateLockedMsg: 'Source rate is unapproved — quote request or demo fixture required.',
      noAddons: 'No add-ons linked to this service family.',
      selectRatePrompt: 'Select a rate option or synthetic demo fixture on the left to configure.',
    },
    cart: {
      title: 'Cart & Quote Summary',
      emptyTitle: 'Your cart is currently empty',
      emptyDesc: 'Explore the 39 service families or test checkout with an approved demo fixture.',
      browseServices: 'Browse Services',
      oneTimeTotal: 'One-Time Total',
      monthlyTotal: 'Recurring Monthly Total',
      externalCosts: 'Approved External Costs',
      taxLabel: 'Tax',
      proceedCheckout: 'Proceed to Checkout',
      submitQuote: 'Request Scoped Quote',
      refreshPrices: 'Refresh Prices',
      staleWarning: 'Price or version changed since added to cart. Refresh snapshot before checkout.',
      remove: 'Remove',
    },
    checkout: {
      title: 'Demo Checkout & Terms Consent',
      signInRequiredTitle: 'Sign in required for checkout',
      signInRequiredDesc: 'Your cart items are preserved. Sign in with a synthetic demo customer account to create an order snapshot.',
      goToLogin: 'Go to Sign In',
      briefLabel: 'Project Brief & Scope Notes',
      briefPlaceholder: 'Describe your business context, goals, and supplied materials...',
      policyConsentLabel: 'I acknowledge the MeticulouSaaS IT universal business policy, scoped order terms, and manual payment verification process.',
      createOrderBtn: 'Create Order Snapshot & Continue to Payment',
      offlineBlocked: 'You are offline. Checkout and payment submissions are disabled until connectivity returns.',
      paymentTitle: 'Manual Payment Submission (Demo Only)',
      paymentSubtitle: 'Notice: No real wallet numbers, scannable QR codes, or payment gateways exist in this build. Enter any synthetic reference.',
      nonScannableQrLabel: 'Non-scannable Demo QR Placeholder (Not a live payment endpoint)',
      methodLabel: 'Select Payment Method',
      referenceLabel: 'Transaction Reference / TrxID',
      referencePlaceholder: 'e.g. DEMO-TRX-9021',
      amountLabel: 'Submitted Amount (BDT)',
      proofLabel: 'Optional Proof Filename (Local metadata preview only)',
      submitPaymentBtn: 'Submit Manual Payment Reference',
      pendingTitle: 'Payment Under Review — No Receipt Issued Yet',
      pendingDesc:
        'Your submission is recorded as SUBMITTED. Order confirmation and receipt issuance occur only after manual founder verification in the Admin Console.',
      goToWorkspaceOrder: 'View Order in Workspace',
    },
    workspace: {
      title: 'Customer Workspace',
      overview: 'Overview',
      business: 'Business Profile',
      products: 'Products',
      assets: 'Brand Assets',
      orders: 'Orders',
      subscriptions: 'Subscriptions',
      billing: 'Billing & Receipts',
      files: 'Deliveries',
      support: 'Support Inbox',
      notifications: 'Notifications',
      signOut: 'Sign Out',
    },
    admin: {
      title: 'Founder Admin Console',
      overview: 'Operations Overview',
      orders: 'Order Queue',
      payments: 'Payment Verification',
      customers: 'Customers',
      catalog: 'Catalog Drafts',
      prices: 'Rate Versions',
      plans: 'Managed Plans',
      content: 'Homepage Content',
      deliveries: 'Publish Deliveries',
      subscriptions: 'Plan Activations',
      settings: 'Payment & Policy',
      audit: 'Audit Log',
      demoRoleBanner: 'Single-Founder Demo Admin Mode — Production enforces MFA and server-side RLS.',
    },
    pwa: {
      installBtn: 'Install App',
      iosInstallBtn: 'Install on iOS',
      iosTitle: 'Install on iPhone / iPad',
      iosSteps: '1. Tap the Share button in Safari. 2. Scroll down and tap Add to Home Screen.',
      close: 'Close',
      offlineBanner: 'Offline Mode — Cached public shell active. Checkout disabled.',
    },
    common: {
      loading: 'Loading...',
      retry: 'Retry',
      save: 'Save',
      cancel: 'Cancel',
      reset: 'Reset',
      back: 'Back',
      status: 'Status',
      actions: 'Actions',
      demoBadge: 'Demo Mode',
      notFoundTitle: 'Page not found',
      notFoundDesc: 'The requested route does not exist or is unavailable.',
      goHome: 'Return Home',
      lightTheme: 'Ivory Light',
      darkTheme: 'Obsidian Dark',
      skipToContent: 'Skip to main content',
    },
    modes: {
      fixed: 'Fixed Scope',
      unit: 'Per Unit',
      hourly: 'Hourly Estimate',
      from: 'Starting From (Quote)',
      quote: 'Custom Quote',
      linked: 'Linked Parent Rate',
      pass_through: 'Pass-through License',
    },
    orderStates: {
      DRAFT: 'Draft',
      AWAITING_PAYMENT: 'Awaiting Payment',
      PAYMENT_REVIEW: 'Payment Review',
      CONFIRMED: 'Confirmed',
      IN_PROGRESS: 'In Progress',
      CLIENT_REVIEW: 'Client Review',
      REVISION_REQUESTED: 'Revision Requested',
      COMPLETED: 'Completed',
      CANCELLED: 'Cancelled',
    },
    paymentStates: {
      SUBMITTED: 'Submitted',
      UNDER_REVIEW: 'Under Review',
      VERIFIED: 'Verified',
      REJECTED: 'Rejected',
      PARTIALLY_REFUNDED: 'Partially Refunded',
      REFUNDED: 'Refunded',
    },
    quoteStates: {
      REQUESTED: 'Requested',
      OFFERED: 'Offered',
      ACCEPTED: 'Accepted',
      EXPIRED: 'Expired',
    },
    subscriptionStates: {
      PENDING: 'Pending',
      ACTIVE: 'Active',
      EXPIRED: 'Expired',
      CANCELLED: 'Cancelled',
    },
  },
};

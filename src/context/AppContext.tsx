import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { mockRepository } from '../data/mockRepository';
import { realRepository } from '../data/realRepository';
import type { IRepository } from '../data/repository';
import type {
  AddonDTO,
  CartCalculationResult,
  CartItemInput,
  CatalogSummary,
  Locale,
  ManagedPlanDTO,
  RateOptionDTO,
  ThemeMode,
  UserSession,
} from '../domain/types';
import { DICTIONARIES, type Dictionary } from '../i18n/dictionary';

const PREF_LOCALE_KEY = 'msit_pref_locale';
const PREF_THEME_KEY = 'msit_pref_theme';
const GUEST_CART_KEY = 'msit_guest_cart_v1';

/**
 * Production Fail-Closed Boundary:
 * Unless VITE_DEMO_MODE is explicitly enabled or running in Vite DEV,
 * production builds fail closed via realRepository (NOT_CONFIGURED).
 */
const IS_DEMO_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === 'true';

interface AppContextValue {
  repo: IRepository;
  isDemoMode: boolean;
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: Dictionary;
  theme: ThemeMode;
  toggleTheme: () => void;
  isOnline: boolean;
  session: UserSession | null;
  signInDemo: (type: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN') => Promise<void>;
  signOut: () => Promise<void>;
  catalog: CatalogSummary | null;
  demoRates: RateOptionDTO[];
  demoAddons: AddonDTO[];
  demoPlans: ManagedPlanDTO[];
  cart: CartItemInput[];
  cartCalc: CartCalculationResult | null;
  addToCart: (item: CartItemInput) => void;
  removeFromCart: (itemId: string) => void;
  updateCartQty: (itemId: string, qty: number) => void;
  refreshCartSnapshots: () => void;
  clearCart: () => void;
  unreadNotifications: number;
  refreshNotificationsCount: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const repo: IRepository = useMemo(() => (IS_DEMO_ENABLED ? mockRepository : realRepository), []);

  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem(PREF_LOCALE_KEY);
      return saved === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(PREF_THEME_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [session, setSession] = useState<UserSession | null>(null);
  const [catalog, setCatalog] = useState<CatalogSummary | null>(null);
  const [demoRates, setDemoRates] = useState<RateOptionDTO[]>([]);
  const [demoAddons, setDemoAddons] = useState<AddonDTO[]>([]);
  const [demoPlans, setDemoPlans] = useState<ManagedPlanDTO[]>([]);

  const [cart, setCart] = useState<CartItemInput[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_CART_KEY);
      return raw ? (JSON.parse(raw) as CartItemInput[]) : [];
    } catch {
      return [];
    }
  });
  const [cartCalc, setCartCalc] = useState<CartCalculationResult | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(PREF_LOCALE_KEY, next);
    } catch {
      // ignore storage failure
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      document.body.className = 'bg-[#101114] text-[#F6F2E8] antialiased selection:bg-[#2459E0] selection:text-white';
    } else {
      root.classList.remove('dark');
      document.body.className = 'bg-[#F6F2E8] text-[#101114] antialiased selection:bg-[#2459E0] selection:text-white';
    }
    try {
      localStorage.setItem(PREF_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Load initial catalog & demo rates
  useEffect(() => {
    let active = true;
    (async () => {
      const [catRes, demoRes, sessRes] = await Promise.all([
        repo.listCatalog(),
        repo.listDemoRates(),
        repo.getSession(),
      ]);
      if (!active) return;
      if (catRes.data) setCatalog(catRes.data);
      if (demoRes.data) {
        setDemoRates(demoRes.data.rates);
        setDemoAddons(demoRes.data.addons);
        setDemoPlans(demoRes.data.plans);
      }
      if (sessRes.data) setSession(sessRes.data);
    })();
    return () => {
      active = false;
    };
  }, [repo]);

  // Persist guest cart IDs & recalculate preview via repository
  useEffect(() => {
    try {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
    let active = true;
    (async () => {
      const res = await repo.calculatePreview(cart);
      if (active && res.data) {
        setCartCalc(res.data);
      }
    })();
    return () => {
      active = false;
    };
  }, [cart, repo]);

  const refreshNotificationsCount = useCallback(async () => {
    if (!session) {
      setUnreadNotifications(0);
      return;
    }
    const res = await repo.listNotifications();
    if (res.data) {
      setUnreadNotifications(res.data.filter((n) => !n.read_at_utc).length);
    }
  }, [repo, session]);

  useEffect(() => {
    refreshNotificationsCount();
  }, [refreshNotificationsCount]);

  const signInDemo = useCallback(
    async (type: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN') => {
      const res = await repo.demoSignIn(type);
      if (res.data) {
        setSession(res.data);
      }
    },
    [repo],
  );

  const signOut = useCallback(async () => {
    await repo.signOut();
    setSession(null);
    setUnreadNotifications(0);
    // Clear scoped account caches on logout (FE07/AC16)
    try {
      sessionStorage.clear();
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter((name) => name.includes('private') || name.includes('user'))
            .map((name) => caches.delete(name)),
        );
      }
    } catch {
      // ignore cache errors
    }
  }, [repo]);

  const addToCart = useCallback((item: CartItemInput) => {
    setCart((prev) => [...prev, item]);
  }, []);

  const removeFromCart = useCallback((itemId: string) => {
    setCart((prev) => prev.filter((i) => i.item_id !== itemId));
  }, []);

  const updateCartQty = useCallback((itemId: string, qty: number) => {
    setCart((prev) =>
      prev.map((i) => (i.item_id === itemId ? { ...i, requested_qty: Math.max(1, Math.min(10000, Math.floor(qty))) } : i)),
    );
  }, []);

  const refreshCartSnapshots = useCallback(() => {
    const allRates = [
      ...(catalog?.core_rate_options ?? []),
      ...(catalog?.solutions ?? []),
      ...(catalog?.managed_plan_tiers ?? []),
      ...demoRates,
      ...demoPlans,
    ];
    const map = new Map(allRates.map((r) => [r.id, r]));
    setCart((prev) =>
      prev.map((item) => {
        const latest = map.get(item.rate_id);
        if (!latest) return item;
        return {
          ...item,
          snapshot_price_version: latest.price_version,
          snapshot_unit_price_minor: latest.price_minor,
        };
      }),
    );
  }, [catalog, demoRates, demoPlans]);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const value: AppContextValue = {
    repo,
    isDemoMode: IS_DEMO_ENABLED,
    locale,
    setLocale,
    t: DICTIONARIES[locale],
    theme,
    toggleTheme,
    isOnline,
    session,
    signInDemo,
    signOut,
    catalog,
    demoRates,
    demoAddons,
    demoPlans,
    cart,
    cartCalc,
    addToCart,
    removeFromCart,
    updateCartQty,
    refreshCartSnapshots,
    clearCart,
    unreadNotifications,
    refreshNotificationsCount,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

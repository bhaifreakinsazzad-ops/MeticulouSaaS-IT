import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { realRepository } from '../data/realRepository';
import type { IRepository } from '../data/repository';
import { getSupabaseClient, isSupabaseConfigured } from '../data/supabaseClient';
import type {
  AddonDTO,
  CartCalculationResult,
  CartItemInput,
  CatalogSummary,
  ContentSettingsRecord,
  Locale,
  ManagedPlanDTO,
  RateOptionDTO,
  ThemeMode,
  UserSession,
} from '../domain/types';
import { DICTIONARIES, type Dictionary } from '../i18n/dictionary';
import {
  ToastContainer,
  type ToastItem,
  type ToastOptions,
  type ToastType,
} from '../components/ui/ToastContainer';

export type { ToastItem, ToastOptions, ToastType };

const MAX_ACTIVE_TOASTS = 5;
const DEFAULT_TOAST_DURATION_MS: Record<ToastType, number> = {
  success: 4500,
  error: 6000,
};

const PREF_LOCALE_KEY = 'msit_pref_locale';
const PREF_THEME_KEY = 'msit_pref_theme';
const GUEST_CART_KEY = 'msit_guest_cart_v1';
const ACCOUNT_CART_PREFIX = 'msit_cart_v1:';

/**
 * Production Fail-Closed Boundary:
 * In Vite production builds (import.meta.env.DEV === false), mockRepository is only
 * dynamically loaded if VITE_DEMO_MODE === 'true'. When VITE_DEMO_MODE is 'false' or unset,
 * Rollup eliminates the dynamic import branch so demoFixtures never ship in dist/.
 */
const IS_DEMO_ENABLED =
  import.meta.env.VITE_DEMO_MODE === 'true' ||
  (import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE !== 'false');

function readCartFromStorage(key: string): CartItemInput[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartItemInput[]) : [];
  } catch {
    return [];
  }
}

function writeCartToStorage(key: string, items: CartItemInput[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

interface AppContextValue {
  repo: IRepository;
  isDemoMode: boolean;
  backendConfigured: boolean;
  sessionLoading: boolean;
  catalogError: string | null;
  authError: string | null;
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: Dictionary;
  theme: ThemeMode;
  toggleTheme: () => void;
  isOnline: boolean;
  session: UserSession | null;
  refreshSession: () => Promise<UserSession | null>;
  signInDemo: (type: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN') => Promise<void>;
  signOut: () => Promise<void>;
  catalog: CatalogSummary | null;
  contentSettings: ContentSettingsRecord | null;
  refreshContentSettings: () => Promise<void>;
  approvedRates: RateOptionDTO[];
  approvedAddons: AddonDTO[];
  approvedPlans: ManagedPlanDTO[];
  /** @deprecated Alias kept for demo fixture components */
  demoRates: RateOptionDTO[];
  /** @deprecated Alias kept for demo fixture components */
  demoAddons: AddonDTO[];
  /** @deprecated Alias kept for demo fixture components */
  demoPlans: ManagedPlanDTO[];
  cart: CartItemInput[];
  cartCalc: CartCalculationResult | null;
  pendingGuestMerge: CartItemInput[] | null;
  resolveGuestCartMerge: (strategy: 'merge' | 'keep_account' | 'use_guest') => void;
  addToCart: (item: CartItemInput) => void;
  removeFromCart: (itemId: string) => void;
  updateCartQty: (itemId: string, qty: number) => void;
  refreshCartSnapshots: () => void;
  clearCart: () => void;
  unreadNotifications: number;
  refreshNotificationsCount: () => Promise<void>;
  toasts: ToastItem[];
  showToast: (input: ToastOptions | string, type?: ToastType) => string;
  toast: {
    success: (message: string, options?: Omit<ToastOptions, 'message' | 'type'>) => string;
    error: (message: string, options?: Omit<ToastOptions, 'message' | 'type'>) => string;
  };
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [repo, setRepo] = useState<IRepository>(realRepository);
  const [repoReady, setRepoReady] = useState<boolean>(!IS_DEMO_ENABLED);
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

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
  const [contentSettings, setContentSettings] = useState<ContentSettingsRecord | null>(null);
  const [approvedRates, setApprovedRates] = useState<RateOptionDTO[]>([]);
  const [approvedAddons, setApprovedAddons] = useState<AddonDTO[]>([]);
  const [approvedPlans, setApprovedPlans] = useState<ManagedPlanDTO[]>([]);

  const [cart, setCart] = useState<CartItemInput[]>(() => readCartFromStorage(GUEST_CART_KEY));
  const [pendingGuestMerge, setPendingGuestMerge] = useState<CartItemInput[] | null>(null);
  const [cartCalc, setCartCalc] = useState<CartCalculationResult | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const activeCartOwnerRef = useRef<string | null>(null);
  const calcSeqRef = useRef<number>(0);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const toastMetaRef = useRef<Map<string, { remainingMs: number; startedAt: number }>>(new Map());
  const toastSeqRef = useRef<number>(0);

  // Dynamically load mockRepository ONLY when IS_DEMO_ENABLED is compile-time enabled
  useEffect(() => {
    let active = true;
    if (IS_DEMO_ENABLED) {
      import('../data/mockRepository')
        .then((mod) => {
          if (!active) return;
          setRepo(mod.mockRepository);
          setRepoReady(true);
        })
        .catch(() => {
          if (!active) return;
          setRepoReady(true);
        });
    }
    return () => {
      active = false;
    };
  }, []);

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

  // Reconcile account-scoped cart when session changes
  const reconcileCartForSession = useCallback((nextSession: UserSession | null) => {
    const nextOwnerId = nextSession?.user_id ?? null;
    const prevOwnerId = activeCartOwnerRef.current;
    if (prevOwnerId === nextOwnerId) return;

    activeCartOwnerRef.current = nextOwnerId;

    if (!nextOwnerId) {
      // Switched to logged-out guest state: load guest storage cleanly
      setPendingGuestMerge(null);
      setCart(readCartFromStorage(GUEST_CART_KEY));
      return;
    }

    const accountKey = `${ACCOUNT_CART_PREFIX}${nextOwnerId}`;
    const accountCart = readCartFromStorage(accountKey);
    const guestCart = readCartFromStorage(GUEST_CART_KEY);

    if (prevOwnerId === null && guestCart.length > 0) {
      if (accountCart.length === 0) {
        writeCartToStorage(accountKey, guestCart);
        writeCartToStorage(GUEST_CART_KEY, []);
        setPendingGuestMerge(null);
        setCart(guestCart);
      } else {
        setCart(accountCart);
        setPendingGuestMerge(guestCart);
      }
      return;
    }

    setPendingGuestMerge(null);
    setCart(accountCart);
  }, []);

  const resolveGuestCartMerge = useCallback(
    (strategy: 'merge' | 'keep_account' | 'use_guest') => {
      const ownerId = activeCartOwnerRef.current;
      const guestItems = pendingGuestMerge ?? [];
      setPendingGuestMerge(null);
      writeCartToStorage(GUEST_CART_KEY, []);
      if (!ownerId) return;

      const accountKey = `${ACCOUNT_CART_PREFIX}${ownerId}`;
      setCart((prev) => {
        let next: CartItemInput[];
        if (strategy === 'keep_account') {
          next = prev;
        } else if (strategy === 'use_guest') {
          next = guestItems;
        } else {
          const seen = new Set(prev.map((i) => i.item_id));
          next = [...prev, ...guestItems.filter((g) => !seen.has(g.item_id))];
        }
        writeCartToStorage(accountKey, next);
        return next;
      });
    },
    [pendingGuestMerge],
  );

  // Load initial catalog, approved/demo rates, and session
  useEffect(() => {
    if (!repoReady) return;
    let active = true;
    setSessionLoading(true);
    setCatalogError(null);
    setAuthError(null);

    (async () => {
      const [catRes, ratesRes, sessRes, contentRes] = await Promise.all([
        repo.listCatalog(),
        IS_DEMO_ENABLED ? repo.listDemoRates() : repo.getApprovedRates(),
        repo.getSession(),
        repo.getContentSettings(),
      ]);
      if (!active) return;

      if (catRes.error) {
        setCatalogError(catRes.error.message);
      }
      if (catRes.data) {
        setCatalog(catRes.data);
      }
      if (contentRes.data) {
        setContentSettings(contentRes.data);
      }
      if (ratesRes.data) {
        setApprovedRates(ratesRes.data.rates);
        setApprovedAddons(ratesRes.data.addons);
        setApprovedPlans(ratesRes.data.plans);
      }
      if (sessRes.error && sessRes.error.code !== 'NOT_CONFIGURED' && sessRes.error.code !== 'UNAUTHENTICATED') {
        setAuthError(sessRes.error.message);
      }
      const nextSess = sessRes.data ?? null;
      setSession(nextSess);
      reconcileCartForSession(nextSess);
      setSessionLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [repo, repoReady, reconcileCartForSession]);

  const refreshContentSettings = useCallback(async () => {
    const res = await repo.getContentSettings();
    if (res.data) {
      setContentSettings(res.data);
    }
  }, [repo]);

  // Subscribe to Supabase auth state changes in production real mode
  useEffect(() => {
    if (IS_DEMO_ENABLED || !isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    if (!client) return;

    let sequence = 0;
    let timer: number | undefined;
    const { data } = client.auth.onAuthStateChange((event) => {
      // Initial state is loaded above. Finish the auth callback before calling the SDK again.
      if (event === 'INITIAL_SESSION') return;
      const current = ++sequence;
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const sessRes = await repo.getSession();
        if (current !== sequence) return;
        const nextSess = sessRes.data ?? null;
        setSession(nextSess);
        reconcileCartForSession(nextSess);
        const ratesRes = await repo.getApprovedRates();
        if (current === sequence && ratesRes.data) {
          setApprovedRates(ratesRes.data.rates);
          setApprovedAddons(ratesRes.data.addons);
          setApprovedPlans(ratesRes.data.plans);
        }
      }, 0);
    });

    return () => {
      ++sequence;
      window.clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, [repo, reconcileCartForSession]);

  const refreshSession = useCallback(async (): Promise<UserSession | null> => {
    const res = await repo.getSession();
    const nextSess = res.data ?? null;
    setSession(nextSess);
    reconcileCartForSession(nextSess);
    return nextSess;
  }, [repo, reconcileCartForSession]);

  // Persist scoped cart & recalculate preview via repository with race guard
  useEffect(() => {
    const key = session ? `${ACCOUNT_CART_PREFIX}${session.user_id}` : GUEST_CART_KEY;
    writeCartToStorage(key, cart);

    const seq = ++calcSeqRef.current;
    if (cart.length === 0) {
      setCartCalc(null);
      return;
    }

    (async () => {
      const res = await repo.calculatePreview(cart);
      if (calcSeqRef.current !== seq) return;
      if (res.data) {
        setCartCalc(res.data);
      } else {
        setCartCalc(null);
      }
    })();
  }, [cart, repo, session]);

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
        reconcileCartForSession(res.data);
      } else if (res.error) {
        setAuthError(res.error.message);
      }
    },
    [repo, reconcileCartForSession],
  );

  const signOut = useCallback(async () => {
    await repo.signOut();
    setSession(null);
    setUnreadNotifications(0);
    setCartCalc(null);
    reconcileCartForSession(null);
    // Clear scoped account caches on logout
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
  }, [repo, reconcileCartForSession]);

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
      ...approvedRates,
      ...approvedPlans,
    ];
    const allAddons = [...(catalog?.addons ?? []), ...approvedAddons];
    const rateMap = new Map(allRates.map((r) => [r.id, r]));
    const addonMap = new Map(allAddons.map((a) => [a.id, a]));

    setCart((prev) =>
      prev.map((item) => {
        const latestRate = rateMap.get(item.rate_id);
        return {
          ...item,
          snapshot_price_version: latestRate ? latestRate.price_version : item.snapshot_price_version,
          snapshot_unit_price_minor: latestRate ? latestRate.price_minor : item.snapshot_unit_price_minor,
          addons: item.addons.map((a) => {
            const latestAddon = addonMap.get(a.addon_id);
            return latestAddon
              ? {
                  ...a,
                  snapshot_price_version: latestAddon.price_version,
                  snapshot_unit_price_minor: latestAddon.price_minor,
                }
              : a;
          }),
        };
      }),
    );
  }, [catalog, approvedRates, approvedPlans, approvedAddons]);

  const clearCart = useCallback(() => {
    setCart([]);
    setCartCalc(null);
  }, []);

  const clearToastTimer = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearToastTimer(id);
      toastMetaRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearToastTimer],
  );

  const scheduleToastRemoval = useCallback(
    (id: string, durationMs: number) => {
      clearToastTimer(id);
      if (durationMs <= 0) return;
      toastMetaRef.current.set(id, { remainingMs: durationMs, startedAt: Date.now() });
      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [clearToastTimer, dismissToast],
  );

  const pauseToast = useCallback(
    (id: string) => {
      const meta = toastMetaRef.current.get(id);
      if (!meta) return;
      clearToastTimer(id);
      const elapsed = Date.now() - meta.startedAt;
      toastMetaRef.current.set(id, {
        remainingMs: Math.max(800, meta.remainingMs - elapsed),
        startedAt: Date.now(),
      });
    },
    [clearToastTimer],
  );

  const resumeToast = useCallback(
    (id: string) => {
      const meta = toastMetaRef.current.get(id);
      if (!meta || toastTimersRef.current.has(id)) return;
      scheduleToastRemoval(id, meta.remainingMs);
    },
    [scheduleToastRemoval],
  );

  const clearToasts = useCallback(() => {
    for (const timer of toastTimersRef.current.values()) {
      clearTimeout(timer);
    }
    toastTimersRef.current.clear();
    toastMetaRef.current.clear();
    setToasts([]);
  }, []);

  useEffect(() => {
    return () => {
      for (const timer of toastTimersRef.current.values()) {
        clearTimeout(timer);
      }
      toastTimersRef.current.clear();
      toastMetaRef.current.clear();
    };
  }, []);

  const showToast = useCallback(
    (input: ToastOptions | string, fallbackType: ToastType = 'success'): string => {
      const normalized: ToastOptions =
        typeof input === 'string' ? { message: input, type: fallbackType } : input;
      const type: ToastType = normalized.type ?? fallbackType;
      const message = normalized.message.trim();
      const id = `toast-${++toastSeqRef.current}-${Date.now().toString(36)}`;
      const durationMs =
        typeof normalized.durationMs === 'number'
          ? Math.max(0, normalized.durationMs)
          : DEFAULT_TOAST_DURATION_MS[type];

      const nextToast: ToastItem = {
        id,
        type,
        title: normalized.title,
        message: message || (type === 'error' ? 'An error occurred.' : 'Action completed.'),
        durationMs,
      };

      setToasts((prev) => {
        const next = [...prev, nextToast];
        if (next.length > MAX_ACTIVE_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_ACTIVE_TOASTS);
          for (const item of evicted) {
            clearToastTimer(item.id);
            toastMetaRef.current.delete(item.id);
          }
          return next.slice(next.length - MAX_ACTIVE_TOASTS);
        }
        return next;
      });

      if (durationMs > 0) {
        scheduleToastRemoval(id, durationMs);
      }
      return id;
    },
    [clearToastTimer, scheduleToastRemoval],
  );

  const toastHelpers = React.useMemo(
    () => ({
      success: (message: string, options?: Omit<ToastOptions, 'message' | 'type'>) =>
        showToast({ ...options, message, type: 'success' }),
      error: (message: string, options?: Omit<ToastOptions, 'message' | 'type'>) =>
        showToast({ ...options, message, type: 'error' }),
    }),
    [showToast],
  );

  const value: AppContextValue = {
    repo,
    isDemoMode: IS_DEMO_ENABLED,
    backendConfigured: IS_DEMO_ENABLED || isSupabaseConfigured(),
    sessionLoading,
    catalogError,
    authError,
    locale,
    setLocale,
    t: DICTIONARIES[locale],
    theme,
    toggleTheme,
    isOnline,
    session,
    refreshSession,
    signInDemo,
    signOut,
    catalog,
    contentSettings,
    refreshContentSettings,
    approvedRates,
    approvedAddons,
    approvedPlans,
    demoRates: approvedRates,
    demoAddons: approvedAddons,
    demoPlans: approvedPlans,
    cart,
    cartCalc,
    pendingGuestMerge,
    resolveGuestCartMerge,
    addToCart,
    removeFromCart,
    updateCartQty,
    refreshCartSnapshots,
    clearCart,
    unreadNotifications,
    refreshNotificationsCount,
    toasts,
    showToast,
    toast: toastHelpers,
    dismissToast,
    clearToasts,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <ToastContainer
        toasts={toasts}
        onDismiss={dismissToast}
        onPause={pauseToast}
        onResume={resumeToast}
        locale={locale}
      />
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
};

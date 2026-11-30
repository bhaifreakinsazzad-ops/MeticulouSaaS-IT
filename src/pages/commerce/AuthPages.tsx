import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView } from '../../components/ui/StateViews';

export const LoginPage: React.FC<{ mode?: 'login' | 'register' | 'reset' | 'callback' }> = ({ mode = 'login' }) => {
  const { signInDemo, session, signOut, locale, t, isDemoMode } = useApp();
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const redirectTarget = params.get('redirect') || '/app';

  const [email, setEmail] = useState('demo.customer@example.invalid');
  const [password, setPassword] = useState('DemoPassword!123');
  const [showPassword, setShowPassword] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [loadingRole, setLoadingRole] = useState<string | null>(null);

  const handleDemoAccount = async (type: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN') => {
    setLoadingRole(type);
    await signInDemo(type);
    setLoadingRole(null);
    if (type === 'FOUNDER_ADMIN') {
      navigate('/admin');
    } else {
      navigate(redirectTarget.startsWith('/admin') ? '/app' : redirectTarget);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    if (!email.includes('@') || (mode !== 'reset' && password.length < 8)) {
      setFormMsg(
        locale === 'bn'
          ? 'সঠিক ইমেইল এবং অন্তত ৮ অক্ষরের পাসওয়ার্ড দিন।'
          : 'Provide a valid email address and a password of at least 8 characters.',
      );
      return;
    }
    if (mode === 'reset') {
      setFormMsg(
        locale === 'bn'
          ? 'ডেমো মোডে প্রকৃত পাসওয়ার্ড রিসেট ইমেইল পাঠানো হয় না। নিচের সিন্থেটিক অ্যাকাউন্ট নির্বাচক ব্যবহার করুন।'
          : 'Password reset emails are inactive in frontend demo mode. Use the synthetic account selector below.',
      );
      return;
    }
    await handleDemoAccount('CUSTOMER');
  };

  if (mode === 'callback') {
    return (
      <PageTransition className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          {locale === 'bn' ? 'অথেনটিকেশন কলব্যাক (অকার্যকর)' : 'Auth Callback (Pending Backend)'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {locale === 'bn'
            ? 'বাস্তব OAuth বা ম্যাজিক লিংক কলব্যাক ব্যাকএন্ড সংযোগের পর সক্রিয় হবে।'
            : 'Real OAuth / magic-link callbacks require production Supabase/Auth configuration.'}
        </p>
        <AppLink to="/login" className="inline-flex rounded-lg bg-[#2459E0] px-4 py-2 text-sm text-white">
          {t.common.back}
        </AppLink>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-2xl px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">
          {mode === 'register'
            ? locale === 'bn'
              ? 'গ্রাহক অ্যাকাউন্ট নিবন্ধন (ডেমো)'
              : 'Create Customer Account (Demo)'
            : mode === 'reset'
              ? locale === 'bn'
                ? 'পাসওয়ার্ড রিসেট (ডেমো)'
                : 'Reset Password (Demo)'
              : t.nav.signIn}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {locale === 'bn'
            ? 'এটি একটি সিন্থেটিক ডেমো সাইন-ইন। প্রকৃত গ্রাহক এবং ফাউন্ডার অ্যাডমিন অথেনটিকেশন প্রোডাকশন ব্যাকএন্ডে চলবে।'
            : 'Synthetic demo authentication boundary. Real credentials, OTP, and founder MFA require backend integration.'}
        </p>
      </div>

      {session && (
        <div className="rounded-xl border border-emerald-500/40 bg-[var(--surface-elevated)] p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <p className="font-semibold text-[var(--text-primary)]">{session.display_name}</p>
            <p className="text-xs font-tabular text-[var(--text-muted)]">
              Role: {session.role} · {session.email}
            </p>
          </div>
          <div className="flex gap-2">
            <AppLink
              to={session.role === 'FOUNDER_ADMIN' ? '/admin' : '/app'}
              className="rounded-lg bg-[#2459E0] px-3.5 py-2 text-xs font-medium text-white"
            >
              {session.role === 'FOUNDER_ADMIN' ? t.nav.admin : t.nav.workspace}
            </AppLink>
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              {t.workspace.signOut}
            </button>
          </div>
        </div>
      )}

      {!isDemoMode ? (
        <ErrorView
          code="NOT_CONFIGURED"
          message="Production authentication backend is not configured yet (fail-closed)."
        />
      ) : (
        <>
          {/* Explicit Synthetic Demo Account Selector */}
          <div className="rounded-xl border border-[#C6A66D]/50 bg-[var(--surface-elevated)] p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#C6A66D] text-sm font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>{locale === 'bn' ? 'সিন্থেটিক ডেমো অ্যাকাউন্ট নির্বাচক' : 'Synthetic Demo Account Selector'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                disabled={Boolean(loadingRole)}
                onClick={() => handleDemoAccount('CUSTOMER')}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[#2459E0] transition-colors space-y-1"
              >
                <p className="text-xs font-semibold text-[#2459E0] dark:text-sky-400">CUSTOMER #1</p>
                <p className="text-sm font-medium text-[var(--text-primary)]">Tariq Hasan (Demo)</p>
                <p className="text-[11px] text-[var(--text-muted)]">Dhaka Craft & Spice</p>
              </button>

              <button
                type="button"
                disabled={Boolean(loadingRole)}
                onClick={() => handleDemoAccount('CUSTOMER_SECOND')}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[#2459E0] transition-colors space-y-1"
              >
                <p className="text-xs font-semibold text-[#2459E0] dark:text-sky-400">CUSTOMER #2</p>
                <p className="text-sm font-medium text-[var(--text-primary)]">Nadia Rahman (Demo)</p>
                <p className="text-[11px] text-[var(--text-muted)]">Isolation Verification</p>
              </button>

              <button
                type="button"
                disabled={Boolean(loadingRole)}
                onClick={() => handleDemoAccount('FOUNDER_ADMIN')}
                className="rounded-lg border border-[#C6A66D]/50 bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[#C6A66D] transition-colors space-y-1"
              >
                <p className="text-xs font-semibold text-[#C6A66D]">FOUNDER_ADMIN</p>
                <p className="text-sm font-medium text-[var(--text-primary)]">Founder Console</p>
                <p className="text-[11px] text-[var(--text-muted)]">Payments, Orders & QA</p>
              </button>
            </div>
          </div>

          {/* Standard Email / Password UI */}
          <form
            onSubmit={handleFormSubmit}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4"
          >
            {formMsg && <ErrorView message={formMsg} />}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                {locale === 'bn' ? 'ইমেইল ঠিকানা' : 'Email Address'}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-pw" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {locale === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    id="auth-pw"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 pr-10 text-sm text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD]"
            >
              {mode === 'register'
                ? locale === 'bn'
                  ? 'ডেমো অ্যাকাউন্ট দিয়ে এগিয়ে যান'
                  : 'Continue with Demo Registration'
                : mode === 'reset'
                  ? locale === 'bn'
                    ? 'রিসেট নির্দেশনা দেখুন'
                    : 'Request Reset (Demo)'
                  : t.nav.signIn}
            </button>

            <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <div className="flex gap-3">
                <AppLink to="/login" className="hover:underline">
                  {t.nav.signIn}
                </AppLink>
                <AppLink to="/register" className="hover:underline">
                  {locale === 'bn' ? 'নিবন্ধন' : 'Register'}
                </AppLink>
                <AppLink to="/reset" className="hover:underline">
                  {locale === 'bn' ? 'পাসওয়ার্ড রিসেট' : 'Reset'}
                </AppLink>
              </div>
              <span className="inline-flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" />
                <span>{locale === 'bn' ? 'ফোন OTP / সোশ্যাল লগইন: নিষ্ক্রিয়' : 'Phone OTP / Social: Unconfigured'}</span>
              </span>
            </div>
          </form>
        </>
      )}
    </PageTransition>
  );
};

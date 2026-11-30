import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { sanitizeRedirectPath } from '../../domain/validation';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView } from '../../components/ui/StateViews';

export const LoginPage: React.FC<{ mode?: 'login' | 'register' | 'reset' | 'callback' }> = ({ mode = 'login' }) => {
  const { repo, signInDemo, refreshSession, session, signOut, locale, t, isDemoMode } = useApp();
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const rawRedirect = params.get('redirect');
  const isRecovery = params.get('type') === 'recovery';

  const capabilities = repo.getAuthCapabilities();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [callbackLoading, setCallbackLoading] = useState(mode === 'callback');

  useEffect(() => {
    if (mode !== 'callback') return;
    let active = true;
    (async () => {
      setCallbackLoading(true);
      const res = await repo.exchangeAuthCallback(window.location.href);
      if (!active) return;
      if (res.error) {
        setFormMsg(res.error.message);
        setCallbackLoading(false);
        return;
      }
      const sess = await refreshSession();
      setCallbackLoading(false);
      if (sess) {
        navigate(sanitizeRedirectPath(rawRedirect, sess.role));
      }
    })();
    return () => {
      active = false;
    };
  }, [mode, repo, refreshSession, navigate, rawRedirect]);

  const handleDemoAccount = async (type: 'CUSTOMER' | 'CUSTOMER_SECOND' | 'FOUNDER_ADMIN') => {
    setSubmitting(true);
    setFormMsg(null);
    await signInDemo(type);
    setSubmitting(false);
    const role = type === 'FOUNDER_ADMIN' ? 'FOUNDER_ADMIN' : 'CUSTOMER';
    navigate(sanitizeRedirectPath(type === 'FOUNDER_ADMIN' ? '/admin' : rawRedirect, role));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    setSuccessMsg(null);

    if (isDemoMode) {
      if (!email.includes('@') || (mode !== 'reset' && password.length < 8)) {
        setFormMsg(
          locale === 'bn'
            ? 'সঠিক ইমেইল এবং অন্তত ৮ অক্ষরের পাসওয়ার্ড দিন।'
            : 'Provide a valid email address and a password of at least 8 characters.',
        );
        return;
      }
      if (mode === 'reset') {
        setSuccessMsg(
          locale === 'bn'
            ? 'ডেমো মোডে প্রকৃত পাসওয়ার্ড রিসেট ইমেইল পাঠানো হয় না। নিচের সিন্থেটিক অ্যাকাউন্ট নির্বাচক ব্যবহার করুন।'
            : 'Password reset emails are inactive in demo mode. Use the synthetic account selector above.',
        );
        return;
      }
      await handleDemoAccount('CUSTOMER');
      return;
    }

    // Production Real Auth Flows
    if (mode === 'reset' && isRecovery) {
      if (newPassword.length < 8) {
        setFormMsg(locale === 'bn' ? 'নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।' : 'New password must be at least 8 characters.');
        return;
      }
      setSubmitting(true);
      const res = await repo.updatePassword(newPassword);
      setSubmitting(false);
      if (res.error) {
        setFormMsg(res.error.message);
        return;
      }
      setSuccessMsg(locale === 'bn' ? 'পাসওয়ার্ড আপডেট হয়েছে। এখন সাইন ইন করুন।' : 'Password updated. You may now sign in.');
      navigate('/login');
      return;
    }

    if (!email.includes('@')) {
      setFormMsg(locale === 'bn' ? 'সঠিক ইমেইল ঠিকানা দিন।' : 'Enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setSubmitting(true);
      const res = await repo.requestPasswordReset(email.trim());
      setSubmitting(false);
      if (res.error) {
        setFormMsg(res.error.message);
        return;
      }
      setSuccessMsg(
        locale === 'bn'
          ? 'যদি অ্যাকাউন্ট থাকে, তবে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে।'
          : 'If an account exists for that email, a reset link has been dispatched.',
      );
      return;
    }

    if (password.length < 8) {
      setFormMsg(locale === 'bn' ? 'পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।' : 'Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    if (mode === 'register') {
      if (displayName.trim().length < 2) {
        setSubmitting(false);
        setFormMsg(locale === 'bn' ? 'অনুগ্রহ করে আপনার নাম লিখুন।' : 'Enter your display name (at least 2 characters).');
        return;
      }
      const res = await repo.register(email.trim(), password, displayName.trim());
      setSubmitting(false);
      if (res.error || !res.data) {
        setFormMsg(res.error?.message ?? 'Registration failed.');
        return;
      }
      if (res.data.emailConfirmationRequired || !res.data.session) {
        setSuccessMsg(
          locale === 'bn'
            ? 'অ্যাকাউন্ট তৈরি হয়েছে। আপনার ইমেইল ইনবক্স যাচাই করে নিশ্চিতকরণ লিংকে ক্লিক করুন।'
            : 'Account created. Please check your inbox and verify your email address before signing in.',
        );
        return;
      }
      const sess = await refreshSession();
      if (sess) navigate(sanitizeRedirectPath(rawRedirect, sess.role));
      return;
    }

    const res = await repo.signIn(email.trim(), password);
    setSubmitting(false);
    if (res.error || !res.data) {
      setFormMsg(locale === 'bn' && res.error?.messageBn ? res.error.messageBn : res.error?.message ?? 'Sign in failed.');
      return;
    }
    const sess = await refreshSession();
    const effective = sess ?? res.data;
    navigate(sanitizeRedirectPath(rawRedirect, effective.role));
  };

  if (mode === 'callback') {
    if (callbackLoading) return <LoadingView label={locale === 'bn' ? 'অথেনটিকেশন যাচাই হচ্ছে...' : 'Completing authentication...'} />;
    return (
      <PageTransition className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          {locale === 'bn' ? 'অথেনটিকেশন কলব্যাক' : 'Authentication Callback'}
        </h1>
        {formMsg ? (
          <ErrorView message={formMsg} />
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">
            {locale === 'bn'
              ? 'সেশন সম্পন্ন না হলে অনুগ্রহ করে আবার সাইন ইন করুন।'
              : 'If you were not redirected automatically, return to sign in.'}
          </p>
        )}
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
              ? 'গ্রাহক অ্যাকাউন্ট নিবন্ধন'
              : 'Create Customer Account'
            : mode === 'reset'
              ? locale === 'bn'
                ? 'পাসওয়ার্ড রিসেট'
                : 'Reset Password'
              : t.nav.signIn}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {isDemoMode
            ? locale === 'bn'
              ? 'এটি একটি সিন্থেটিক ডেমো সাইন-ইন। প্রকৃত গ্রাহক এবং ফাউন্ডার অ্যাডমিন অথেনটিকেশন প্রোডাকশন ব্যাকএন্ডে চলবে।'
              : 'Synthetic demo authentication boundary. Real credentials and founder MFA run in production.'
            : locale === 'bn'
              ? 'আপনার নিবন্ধিত ইমেইল ও পাসওয়ার্ড দিয়ে নিরাপদ ওয়ার্কস্পেসে প্রবেশ করুন।'
              : 'Sign in with your verified credentials to access your private business workspace.'}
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

      {!isDemoMode && !capabilities.backend_configured ? (
        <ErrorView
          code="NOT_CONFIGURED"
          message="Production authentication backend is not configured yet (fail-closed)."
        />
      ) : (
        <>
          {isDemoMode && (
            <div className="rounded-xl border border-[#C6A66D]/50 bg-[var(--surface-elevated)] p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#C6A66D] text-sm font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>{locale === 'bn' ? 'সিন্থেটিক ডেমো অ্যাকাউন্ট নির্বাচক' : 'Synthetic Demo Account Selector'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoAccount('CUSTOMER')}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[#2459E0] transition-colors space-y-1"
                >
                  <p className="text-xs font-semibold text-[#2459E0] dark:text-sky-400">CUSTOMER #1</p>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Tariq Hasan (Demo)</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Dhaka Craft & Spice</p>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoAccount('CUSTOMER_SECOND')}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[#2459E0] transition-colors space-y-1"
                >
                  <p className="text-xs font-semibold text-[#2459E0] dark:text-sky-400">CUSTOMER #2</p>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Nadia Rahman (Demo)</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Isolation Verification</p>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoAccount('FOUNDER_ADMIN')}
                  className="rounded-lg border border-[#C6A66D]/50 bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[#C6A66D] transition-colors space-y-1"
                >
                  <p className="text-xs font-semibold text-[#C6A66D]">FOUNDER_ADMIN</p>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Founder Console</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Payments, Orders & QA</p>
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={handleFormSubmit}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-6 space-y-4"
          >
            {formMsg && <ErrorView message={formMsg} />}
            {successMsg && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-start gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {locale === 'bn' ? 'পূর্ণ নাম / ব্যবসার প্রতিনিধি' : 'Full Name'}
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            )}

            {!(mode === 'reset' && isRecovery) && (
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
            )}

            {mode === 'reset' && isRecovery ? (
              <div>
                <label htmlFor="auth-new-pw" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {locale === 'bn' ? 'নতুন পাসওয়ার্ড' : 'New Password'}
                </label>
                <input
                  id="auth-new-pw"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            ) : (
              mode !== 'reset' && (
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
              )
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#2459E0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1D49BD] disabled:opacity-50"
            >
              {mode === 'register'
                ? locale === 'bn'
                  ? 'গ্রাহক অ্যাকাউন্ট তৈরি করুন'
                  : 'Create Account'
                : mode === 'reset'
                  ? isRecovery
                    ? locale === 'bn'
                      ? 'নতুন পাসওয়ার্ড সেট করুন'
                      : 'Update Password'
                    : locale === 'bn'
                      ? 'রিসেট লিংক পাঠান'
                      : 'Send Reset Link'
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
                <span>
                  {capabilities.google_oauth_enabled || capabilities.phone_otp_enabled
                    ? 'OAuth/OTP Enabled'
                    : locale === 'bn'
                      ? 'ফোন OTP / সোশ্যাল লগইন: নিষ্ক্রিয়'
                      : 'Phone OTP / Social: Disabled'}
                </span>
              </span>
            </div>
          </form>
        </>
      )}
    </PageTransition>
  );
};

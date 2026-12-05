import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { trackConversionEvent } from '../../domain/analytics';
import { sanitizeRedirectPath } from '../../domain/validation';
import { AppLink, useRouter } from '../../router';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { ErrorView, LoadingView, StatusLabel } from '../../components/ui/StateViews';
import { OfficialLogoTile } from '../../components/brand/OfficialLogoTile';

export const LoginPage: React.FC<{ mode?: 'login' | 'register' | 'reset' | 'callback' }> = ({ mode = 'login' }) => {
  const { repo, signInDemo, refreshSession, session, signOut, locale, t, isDemoMode } = useApp();
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const rawRedirect = params.get('redirect');
  const isRecovery = params.get('type') === 'recovery';
  const customerReturnPath = rawRedirect ? sanitizeRedirectPath(rawRedirect, 'CUSTOMER') : '';
  const customerReturnQuery =
    rawRedirect && mode !== 'reset' && customerReturnPath !== '/reset'
      ? `?redirect=${encodeURIComponent(customerReturnPath)}`
      : '';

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
    setPassword('');
    setNewPassword('');
    setShowPassword(false);
    setFormMsg(null);
    setSuccessMsg(null);
  }, [mode, session?.user_id]);

  useEffect(() => {
    if (mode !== 'callback') return;
    let active = true;
    (async () => {
      setCallbackLoading(true);
      setFormMsg(null);
      const res = await repo.exchangeAuthCallback(window.location.href);
      if (!active) return;
      if (res.error) {
        setFormMsg(locale === 'bn' && res.error.messageBn ? res.error.messageBn : res.error.message);
        setCallbackLoading(false);
        return;
      }
      const sess = await refreshSession();
      if (!active) return;
      setCallbackLoading(false);
      if (isRecovery && sess) {
        navigate('/reset?type=recovery');
        return;
      }
      if (sess) {
        trackConversionEvent('account_verified', {
          locale,
          flowKey: sess.role,
          props: { auth_mode: 'callback' },
        });
        navigate(sanitizeRedirectPath(rawRedirect, sess.role));
      } else {
        setFormMsg(
          locale === 'bn'
            ? 'ইমেইল যাচাইকরণ লিংকের সেশন পাওয়া যায়নি বা মেয়াদ শেষ হয়েছে। অনুগ্রহ করে পুনরায় সাইন ইন করুন।'
            : 'Verification session could not be restored or the link expired. Please sign in or request a new link.',
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [mode, repo, refreshSession, navigate, rawRedirect, isRecovery, locale]);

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
      const res = await repo.register(
        email.trim(),
        password,
        displayName.trim(),
        customerReturnPath || undefined,
      );
      setSubmitting(false);
      if (res.error || !res.data) {
        setFormMsg(
          locale === 'bn' && res.error?.messageBn
            ? res.error.messageBn
            : res.error?.message ?? 'Registration failed.',
        );
        return;
      }
      trackConversionEvent('account_created', {
        locale,
        flowKey: 'register',
        props: { email_confirmation_required: Boolean(res.data.emailConfirmationRequired) },
      });
      if (res.data.emailConfirmationRequired || !res.data.session) {
        setSuccessMsg(
          locale === 'bn'
            ? 'অ্যাকাউন্ট তৈরি হয়েছে। আপনার ইমেইল ইনবক্স যাচাই করে নিশ্চিতকরণ লিংকে ক্লিক করুন — যাচাইয়ের পর স্বয়ংক্রিয়ভাবে নির্ধারিত ধাপে ফিরে আসবেন।'
            : 'Account created. Check your inbox and verify your email link — verification will return you directly to your pending step.',
        );
        return;
      }
      const sess = await refreshSession();
      if (sess) {
        trackConversionEvent('account_verified', {
          locale,
          flowKey: sess.role,
          props: { auth_mode: 'register' },
        });
        navigate(sanitizeRedirectPath(rawRedirect, sess.role));
      }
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
      <PageTransition className="mx-auto max-w-xl px-4 py-16 text-center space-y-5">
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
        <div className="flex flex-wrap items-center justify-center gap-3">
          <AppLink
            to={`/login${customerReturnQuery}`}
            className="inline-flex rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-4 py-2 text-sm font-medium text-white"
          >
            {t.nav.signIn}
          </AppLink>
          <AppLink
            to="/reset"
            className="inline-flex rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
          >
            {locale === 'bn' ? 'পাসওয়ার্ড রিসেট' : 'Reset Password'}
          </AppLink>
          <AppLink
            to="/quotes/new"
            className="inline-flex rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {t.cart.submitQuote}
          </AppLink>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-4xl px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="atelier-card rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusLabel
              bordered
              tone={isDemoMode ? 'gold' : 'blue'}
              icon="lock"
              label={
                isDemoMode
                  ? locale === 'bn'
                    ? 'সিন্থেটিক ডেমো অথেনটিকেশন'
                    : 'Synthetic Demo Auth'
                  : locale === 'bn'
                    ? 'সুরক্ষিত সেশন প্রবেশ'
                    : 'Protected Workspace Auth'
              }
            />
          </div>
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
          <p className="text-sm text-[var(--text-secondary)] max-w-xl">
            {isDemoMode
              ? locale === 'bn'
                ? 'এটি একটি সিন্থেটিক ডেমো সাইন-ইন। প্রকৃত গ্রাহক এবং ফাউন্ডার অ্যাডমিন অথেনটিকেশন প্রোডাকশন ব্যাকএন্ডে চলবে।'
                : 'Synthetic demo authentication boundary. Real credentials and founder MFA run in production.'
              : locale === 'bn'
                ? 'আপনার নিবন্ধিত ইমেইল ও পাসওয়ার্ড দিয়ে নিরাপদ ওয়ার্কস্পেসে প্রবেশ করুন।'
                : 'Sign in with your verified credentials to access your private business workspace.'}
          </p>
        </div>
        <div className="hidden sm:block shrink-0">
          <OfficialLogoTile variant="atelier" sizeClassName="w-24 sm:w-28" />
        </div>
      </div>

      {customerReturnPath && mode !== 'reset' && customerReturnPath !== '/app' && (
        <div
          data-testid="auth-return-continuity"
          className="rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] px-5 py-3.5 text-xs text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {locale === 'bn'
              ? `সাইন-ইন বা ইমেইল যাচাইয়ের পর আপনাকে স্বয়ংক্রিয়ভাবে "${customerReturnPath}" ধাপে ফিরিয়ে নেওয়া হবে — আপনার কার্ট বা কোটেশন খসড়া সংরক্ষিত থাকবে।`
              : `After sign-in or verification, you will return directly to "${customerReturnPath}" with your cart or quote draft preserved.`}
          </span>
        </div>
      )}

      {session && (
        <div
          style={{
            borderColor: 'var(--semantic-emerald-border)',
            backgroundColor: 'var(--semantic-emerald-bg)',
          }}
          className="rounded-xl border p-5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="text-sm space-y-0.5">
            <p className="font-semibold text-[var(--text-primary)]">{session.display_name}</p>
            <p className="text-xs font-tabular text-[var(--text-secondary)]">
              Role: {session.role} · {session.email}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <AppLink
              to={session.role === 'FOUNDER_ADMIN' ? '/admin' : '/app'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              <span>{session.role === 'FOUNDER_ADMIN' ? t.nav.admin : t.nav.workspace}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </AppLink>
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)] whitespace-nowrap shrink-0"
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={isDemoMode ? 'lg:col-span-7' : 'lg:col-span-8 lg:col-start-3'}>
            <form
              onSubmit={handleFormSubmit}
              className="atelier-card rounded-xl p-6 space-y-4"
            >
              {formMsg && <ErrorView message={formMsg} />}
              {successMsg && (
                <div
                  role="status"
                  style={{
                    borderColor: 'var(--semantic-emerald-border)',
                    backgroundColor: 'var(--semantic-emerald-bg)',
                    color: 'var(--semantic-emerald)',
                  }}
                  className="rounded-lg border p-3.5 flex items-start gap-2.5 text-xs font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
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
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
                className="w-full rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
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
                <div className="flex flex-wrap gap-3">
                  <AppLink to={`/login${customerReturnQuery}`} className="hover:text-[var(--text-primary)] hover:underline whitespace-nowrap">
                    {t.nav.signIn}
                  </AppLink>
                  <AppLink to={`/register${customerReturnQuery}`} className="hover:text-[var(--text-primary)] hover:underline whitespace-nowrap">
                    {locale === 'bn' ? 'নিবন্ধন' : 'Register'}
                  </AppLink>
                  <AppLink to="/reset" className="hover:text-[var(--text-primary)] hover:underline whitespace-nowrap">
                    {locale === 'bn' ? 'পাসওয়ার্ড রিসেট' : 'Reset'}
                  </AppLink>
                </div>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {capabilities.google_oauth_enabled || capabilities.phone_otp_enabled
                      ? 'OAuth/OTP Enabled'
                      : locale === 'bn'
                        ? 'ফোন OTP / সোশ্যাল লগইন: নিষ্ক্রিয়'
                        : 'Phone OTP / Social: Disabled'}
                  </span>
                </span>
              </div>

              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-[11px] text-[var(--text-muted)] flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {locale === 'bn'
                    ? 'প্রোডাকশনে ফাউন্ডার কনসোলে প্রবেশের জন্য AAL2 MFA যাচাই এবং সার্ভার-সাইড RLS নীতি বাধ্যতামূলক।'
                    : 'Production Founder Console access strictly enforces AAL2 MFA verification and server-side RLS policies.'}
                </span>
              </div>
            </form>
          </div>

          {isDemoMode && (
            <aside className="lg:col-span-5 rounded-xl border border-[var(--border-gold)] bg-[var(--surface-elevated)] p-5 space-y-4">
              <div className="flex items-center gap-2 text-[var(--accent-gold)] text-sm font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{locale === 'bn' ? 'সিন্থেটিক ডেমো অ্যাকাউন্ট নির্বাচক' : 'Synthetic Demo Account Selector'}</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {locale === 'bn'
                  ? 'বিভিন্ন ভূমিকা ও টেন্যান্ট আইসোলেশন পরীক্ষা করতে একটি ডেমো অ্যাকাউন্ট নির্বাচন করুন।'
                  : 'Select a synthetic role profile to inspect customer tenant isolation or founder controls.'}
              </p>
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoAccount('CUSTOMER')}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[var(--accent-primary)] transition-colors space-y-0.5"
                >
                  <p className="text-xs font-semibold font-tabular text-[var(--semantic-blue)]">CUSTOMER #1</p>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Tariq Hasan (Demo)</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Dhaka Craft &amp; Spice</p>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoAccount('CUSTOMER_SECOND')}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[var(--accent-primary)] transition-colors space-y-0.5"
                >
                  <p className="text-xs font-semibold font-tabular text-[var(--semantic-blue)]">CUSTOMER #2</p>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Nadia Rahman (Demo)</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Isolation Verification</p>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoAccount('FOUNDER_ADMIN')}
                  className="w-full rounded-lg border border-[var(--border-gold)] bg-[var(--surface-canvas)] p-3.5 text-left hover:border-[var(--border-gold-strong)] transition-colors space-y-0.5"
                >
                  <p className="text-xs font-semibold font-tabular text-[var(--accent-gold)]">FOUNDER_ADMIN</p>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Founder Console</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Payments, Orders &amp; QA</p>
                </button>
              </div>
            </aside>
          )}
        </div>
      )}
    </PageTransition>
  );
};

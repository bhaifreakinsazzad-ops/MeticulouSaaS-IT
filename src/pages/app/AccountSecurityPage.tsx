import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getSupabaseClient } from '../../data/supabaseClient';
import { AppLink } from '../../router';
import { WorkspaceLayout } from './WorkspaceLayout';

export function AccountSecurityPage() {
  const { session } = useApp();
  return <WorkspaceLayout>{session && <Authenticator key={session.user_id} />}</WorkspaceLayout>;
}

function Authenticator() {
  const { session, locale, isDemoMode, refreshSession } = useApp();
  const bn = locale === 'bn';
  const [factors, setFactors] = useState<{ id: string; name: string }[]>([]);
  const [factorId, setFactorId] = useState('');
  const [setup, setSetup] = useState<{ qr: string; key: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function discardPendingFactor() {
    const client = getSupabaseClient();
    if (!client || !factorId || !setup) return;
    setBusy(true);
    const result = await client.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (result.error) {
      setError(bn ? 'সেটআপ বাতিল করা যায়নি। আবার চেষ্টা করুন।' : 'Could not cancel setup. Please try again.');
      return;
    }
    setFactorId('');
    setSetup(null);
    setCode('');
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || isDemoMode || !session || session.mfa_verified) return;
    const client = getSupabaseClient();
    if (!client) return;
    setBusy(true);
    setError('');
    try {
      if (factorId) {
        const result = await client.auth.mfa.challengeAndVerify({ factorId, code });
        setCode('');
        if (result.error) throw result.error;
        setSetup(null);
        await refreshSession();
      } else {
        const listed = await client.auth.mfa.listFactors();
        if (listed.error) throw listed.error;
        const existing = listed.data.totp;
        if (existing.length) {
          setFactors(existing.map((factor, index) => ({
            id: factor.id,
            name: factor.friendly_name || (bn ? 'অথেন্টিকেটর ' : 'Authenticator ') + (index + 1),
          })));
          setFactorId(existing[0].id);
        } else {
          // A refreshed or interrupted enrollment has no recoverable setup secret.
          // Remove only this account's unverified TOTP factors before starting again.
          for (const pending of listed.data.all.filter(
            factor => factor.factor_type === 'totp' && factor.status === 'unverified',
          )) {
            const removed = await client.auth.mfa.unenroll({ factorId: pending.id });
            if (removed.error) throw removed.error;
          }
          const result = await client.auth.mfa.enroll({ factorType: 'totp', issuer: 'MeticulouSaaS IT' });
          if (result.error) throw result.error;
          setSetup({ qr: result.data.totp.qr_code, key: result.data.totp.secret });
          setFactorId(result.data.id);
        }
      }
    } catch {
      setError(factorId
        ? (bn ? 'যাচাই করা যায়নি। অ্যাপের বর্তমান কোড দিয়ে আবার চেষ্টা করুন।' : 'Verification failed. Try the current code from your authenticator.')
        : (bn ? 'অথেন্টিকেটর চালু করা যায়নি। আবার চেষ্টা করুন।' : 'Could not open authenticator setup. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="atelier-card max-w-xl p-6 sm:p-8 space-y-5">
      <h1 className="font-display text-3xl">{bn ? 'অ্যাকাউন্ট সুরক্ষা' : 'Account security'}</h1>
      {isDemoMode ? <p>{bn ? 'অথেন্টিকেটর ব্যবহার করতে আসল অ্যাকাউন্টে প্রবেশ করুন।' : 'Sign in with a real account to use an authenticator.'}</p>
        : session?.mfa_verified ? <div className="space-y-3" role="status" data-testid="authenticator-verified">
          <p>{bn ? 'এই সেশনে দুই ধাপে যাচাই সম্পন্ন হয়েছে।' : 'Two-step verification is complete for this session.'}</p>
          {session.role === 'FOUNDER_ADMIN' && <AppLink to="/admin" className="underline">{bn ? 'ফাউন্ডার কনসোল খুলুন' : 'Open founder console'}</AppLink>}
        </div> : <form data-testid="authenticator-form" onSubmit={submit} className="space-y-4">
          <p className="text-[var(--text-secondary)]">{bn ? 'অথেন্টিকেটর অ্যাপ দিয়ে আপনার পরিচয় যাচাই করুন।' : 'Confirm your identity using an authenticator app.'}</p>
          {setup && <div className="space-y-2"><p>{bn ? 'অ্যাপ দিয়ে এই কিউআর কোডটি স্ক্যান করুন।' : 'Scan this QR code in your authenticator app.'}</p><img src={setup.qr} alt={bn ? 'অথেন্টিকেটর সেটআপ কোড' : 'Authenticator setup code'} className="bg-white p-3 w-48 h-48" />
            <details><summary>{bn ? 'সেটআপ কী ব্যবহার করুন' : 'Use a setup key instead'}</summary>
              <code className="break-all select-all">{setup.key}</code>
            </details>
          </div>}
          {factors.length > 1 && <label className="block">{bn ? 'অথেন্টিকেটর' : 'Authenticator'}
            <select value={factorId} onChange={e => {setFactorId(e.target.value); setCode('');}} className="block bg-[var(--surface-canvas)]">
              {factors.map(factor => <option key={factor.id} value={factor.id}>{factor.name}</option>)}
            </select>
          </label>}
          {factorId && <label className="block">{bn ? 'ছয় সংখ্যার কোড' : 'Six-digit code'}
            <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code}
              onChange={e => setCode(e.target.value)} className="block mt-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-tabular" />
          </label>}
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={busy} className="rounded-lg bg-[var(--accent-primary)] text-white px-4 py-2 disabled:opacity-60">
            {busy ? (bn ? 'অপেক্ষা করুন…' : 'Please wait…') : factorId ? (bn ? 'কোড যাচাই করুন' : 'Verify code') : (bn ? 'অথেন্টিকেটর খুলুন' : 'Open authenticator setup')}
          </button>
          {setup && <button type="button" disabled={busy} onClick={discardPendingFactor} className="ml-3 rounded-lg border border-[var(--border-hairline)] px-4 py-2 disabled:opacity-60">
            {bn ? 'সেটআপ বাতিল করুন' : 'Cancel setup'}
          </button>}
        </form>}
    </section>
  );
}

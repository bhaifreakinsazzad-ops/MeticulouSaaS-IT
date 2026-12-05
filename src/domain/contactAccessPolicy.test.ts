import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MockRepository } from '../data/mockRepository';
import { realRepository } from '../data/realRepository';
import { validatePublicContactSettings } from './validation';

const MIGRATIONS_DIR = path.resolve('supabase/migrations');
const SMOKE_SQL_PATH = path.resolve('supabase/tests/rls_and_ledger_smoke.sql');
const CONTACT_LIVE_TEST_PATH = path.resolve('scripts/contact-access-test.ts');

test('SQL migrations 0017–0019 seal content_settings, enforce published_content_settings projection read-only grants, and revoke internal trigger RPC', () => {
  const sql0017 = fs.readFileSync(path.join(MIGRATIONS_DIR, '0017_public_contact_settings.sql'), 'utf8');
  const sql0018 = fs.readFileSync(path.join(MIGRATIONS_DIR, '0018_public_contact_security_boundary.sql'), 'utf8');
  const sql0019 = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '0019_engagement_requirements_and_structured_context.sql'),
    'utf8',
  );
  const smokeSql = fs.readFileSync(SMOKE_SQL_PATH, 'utf8');

  // Projection table & RLS policies
  assert.ok(sql0018.includes('CREATE TABLE IF NOT EXISTS public.published_content_settings'));
  assert.ok(sql0018.includes('ALTER TABLE public.published_content_settings ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql0018.includes('CREATE POLICY published_content_settings_public_read ON public.published_content_settings'));
  assert.ok(sql0018.includes('FOR SELECT TO anon, authenticated'));
  assert.ok(sql0018.includes('REVOKE INSERT, UPDATE, DELETE ON public.published_content_settings FROM anon, authenticated;'));
  assert.ok(sql0018.includes('GRANT SELECT ON public.published_content_settings TO anon, authenticated;'));

  // Public view backed by sanitized projection with security_invoker = true
  assert.ok(sql0018.includes('CREATE OR REPLACE VIEW public.content_settings_public_view'));
  assert.ok(sql0018.includes('WITH (security_invoker = true)'));
  assert.ok(sql0018.includes('FROM public.published_content_settings pcs'));
  assert.ok(sql0018.includes('GRANT SELECT ON public.content_settings_public_view TO anon, authenticated;'));

  // Raw content_settings sealed exclusively behind Founder AAL2
  assert.ok(sql0018.includes('DROP POLICY IF EXISTS content_settings_public_read ON public.content_settings;'));
  assert.ok(sql0018.includes('CREATE POLICY content_settings_founder_only_read ON public.content_settings'));
  assert.ok(sql0018.includes('USING (public.msit_is_founder_aal2());'));
  assert.ok(sql0018.includes('REVOKE SELECT ON public.content_settings FROM anon;'));
  assert.ok(sql0018.includes('REVOKE INSERT, UPDATE, DELETE ON public.content_settings FROM anon, authenticated;'));

  // Founder-only RPCs require AAL2 & revoke PUBLIC/anon execute
  assert.ok(sql0018.includes('CREATE OR REPLACE FUNCTION public.rpc_admin_get_content()'));
  assert.ok(sql0018.includes('REVOKE ALL ON FUNCTION public.rpc_admin_get_content() FROM PUBLIC, anon;'));
  assert.ok(sql0018.includes('GRANT EXECUTE ON FUNCTION public.rpc_admin_get_content() TO authenticated;'));
  assert.ok(sql0017.includes('REVOKE ALL ON FUNCTION public.rpc_admin_save_content(jsonb) FROM PUBLIC, anon;'));
  assert.ok(sql0018.includes('REVOKE ALL ON FUNCTION public.rpc_admin_save_content(jsonb) FROM PUBLIC, anon;'));
  assert.ok(sql0018.includes('IF NOT public.msit_is_founder_aal2() THEN'));

  // Trigger helper execution revoked from all untrusted roles in 0019
  assert.ok(
    sql0019.includes('REVOKE ALL ON FUNCTION public.msit_sync_published_content_settings() FROM PUBLIC, anon, authenticated;'),
  );

  // Transactional smoke SQL verifies anon, customer, Founder AAL1, and Founder AAL2 boundaries
  assert.ok(smokeSql.includes('SET LOCAL ROLE anon'));
  assert.ok(smokeSql.includes('anon must not read raw content_settings table directly'));
  assert.ok(smokeSql.includes('Customer must not read any rows from sealed public.content_settings table'));
  assert.ok(smokeSql.includes('Founder without AAL2 MFA must not read rows from sealed public.content_settings'));
  assert.ok(smokeSql.includes('content_settings_public_view must mask draft contact email to NULL when public_contact_enabled=false'));
});

test('MockRepository enforces role access control and masks disabled public contact channels while preserving Founder drafts', async () => {
  const repo = new MockRepository(() => true);

  // Guest (anon) can read public projection, but cannot invoke admin content RPC equivalents
  const guestPub = await repo.getContentSettings();
  assert.equal(guestPub.error, null);
  assert.equal(guestPub.data?.public_contact_enabled, false);
  assert.equal(guestPub.data?.public_contact_email, null);
  assert.equal(guestPub.data?.public_contact_whatsapp_url, null);
  assert.equal(guestPub.data?.public_contact_hours, null);

  const guestAdminRead = await repo.adminGetContentSettings();
  assert.equal(guestAdminRead.error?.code, 'FORBIDDEN');
  const guestAdminSave = await repo.adminSaveContent({
    ...guestPub.data!,
    public_contact_enabled: true,
    public_contact_email: 'guest@example.invalid',
  });
  assert.equal(guestAdminSave.error?.code, 'FORBIDDEN');

  // Authenticated Customer cannot invoke admin content RPC equivalents
  await repo.demoSignIn('CUSTOMER');
  const custAdminRead = await repo.adminGetContentSettings();
  assert.equal(custAdminRead.error?.code, 'FORBIDDEN');
  const custAdminSave = await repo.adminSaveContent({
    ...guestPub.data!,
    public_contact_enabled: true,
    public_contact_email: 'customer@example.invalid',
  });
  assert.equal(custAdminSave.error?.code, 'FORBIDDEN');

  // Founder signs in and saves draft contact settings while disabled
  await repo.demoSignIn('FOUNDER_ADMIN');
  const initialFounder = await repo.adminGetContentSettings();
  assert.equal(initialFounder.error, null);

  const invalidEmailRes = await repo.adminSaveContent({
    ...initialFounder.data!,
    public_contact_email: 'invalid-email',
  });
  assert.equal(invalidEmailRes.error?.code, 'VALIDATION');

  const invalidWhatsappRes = await repo.adminSaveContent({
    ...initialFounder.data!,
    public_contact_whatsapp_url: 'http://wa.me/8801700000001',
  });
  assert.equal(invalidWhatsappRes.error?.code, 'VALIDATION');

  const invalidHoursRes = await repo.adminSaveContent({
    ...initialFounder.data!,
    public_contact_hours: 'A'.repeat(121),
  });
  assert.equal(invalidHoursRes.error?.code, 'VALIDATION');

  const draftSaved = await repo.adminSaveContent({
    ...initialFounder.data!,
    public_contact_enabled: false,
    public_contact_email: 'founder-draft@meticulousaas.invalid',
    public_contact_whatsapp_url: 'https://wa.me/8801700000123',
    public_contact_hours: 'Sun–Thu 09:00–18:00 BST',
  });
  assert.equal(draftSaved.error, null);
  assert.equal(draftSaved.data?.public_contact_email, 'founder-draft@meticulousaas.invalid');

  // Disabled public projection masks draft channels even while Founder retains unmasked values
  const publicMasked = await repo.getContentSettings();
  assert.equal(publicMasked.error, null);
  assert.equal(publicMasked.data?.public_contact_enabled, false);
  assert.equal(publicMasked.data?.public_contact_email, null);
  assert.equal(publicMasked.data?.public_contact_whatsapp_url, null);
  assert.equal(publicMasked.data?.public_contact_hours, null);

  await repo.demoSignIn('CUSTOMER');
  const custMasked = await repo.getContentSettings();
  assert.equal(custMasked.data?.public_contact_email, null);

  await repo.signOut();
  const anonMasked = await repo.getContentSettings();
  assert.equal(anonMasked.data?.public_contact_email, null);

  // Founder enables public contact -> public projection reveals validated channels, disabling re-masks them
  await repo.demoSignIn('FOUNDER_ADMIN');
  const published = await repo.adminSaveContent({
    ...draftSaved.data!,
    public_contact_enabled: true,
  });
  assert.equal(published.error, null);

  await repo.signOut();
  const anonVisible = await repo.getContentSettings();
  assert.equal(anonVisible.data?.public_contact_enabled, true);
  assert.equal(anonVisible.data?.public_contact_email, 'founder-draft@meticulousaas.invalid');
  assert.equal(anonVisible.data?.public_contact_whatsapp_url, 'https://wa.me/8801700000123');
  assert.equal(anonVisible.data?.public_contact_hours, 'Sun–Thu 09:00–18:00 BST');

  await repo.demoSignIn('FOUNDER_ADMIN');
  const disabledAgain = await repo.adminSaveContent({
    ...published.data!,
    public_contact_enabled: false,
  });
  assert.equal(disabledAgain.error, null);
  assert.equal(disabledAgain.data?.public_contact_email, 'founder-draft@meticulousaas.invalid');

  await repo.signOut();
  const anonRemasked = await repo.getContentSettings();
  assert.equal(anonRemasked.data?.public_contact_enabled, false);
  assert.equal(anonRemasked.data?.public_contact_email, null);
});

test('validatePublicContactSettings & RealRepository enforce fail-closed validation and backend isolation', async () => {
  assert.equal(validatePublicContactSettings({ public_contact_email: 'bad' }).ok, false);
  assert.equal(validatePublicContactSettings({ public_contact_whatsapp_url: 'http://wa.me/8801711111111' }).ok, false);
  assert.equal(
    validatePublicContactSettings({ public_contact_whatsapp_url: 'https://wa.me/8801711111111' }).ok,
    true,
  );
  assert.equal(
    validatePublicContactSettings({ public_contact_whatsapp_url: 'https://api.whatsapp.com/send?phone=8801711111111' }).ok,
    true,
  );

  const pub = await realRepository.getContentSettings();
  assert.equal(pub.error?.code, 'NOT_CONFIGURED');
  const admGet = await realRepository.adminGetContentSettings();
  assert.equal(admGet.error?.code, 'NOT_CONFIGURED');
  const admSave = await realRepository.adminSaveContent({
    hero_headline_bn: 'Test',
    hero_headline_en: 'Test',
    featured_solution_ids: ['K01'],
    launchsite_preview_enabled: true,
    universal_policy_version: 'MSIT-POLICY-v1',
    universal_policy_summary_en: 'Policy summary EN',
    universal_policy_summary_bn: 'Policy summary BN',
    public_contact_enabled: true,
    public_contact_email: 'test@example.invalid',
    public_contact_whatsapp_url: 'https://wa.me/8801711111111',
    public_contact_hours: '09:00-18:00',
  });
  assert.equal(admSave.error?.code, 'NOT_CONFIGURED');
});

test('Live PostgREST contact access-control integration suite covers all 4 roles, endpoints, and DML denials', () => {
  const script = fs.readFileSync(CONTACT_LIVE_TEST_PATH, 'utf8');
  const requiredAssertions = [
    "'anon'",
    "'CUSTOMER'",
    "'founderAal1'",
    "'founderAal2'",
    'published_content_settings',
    'content_settings_public_view',
    'content_settings?select=*',
    'rpc/rpc_admin_get_content',
    'rpc/rpc_admin_save_content',
    'rpc/msit_sync_published_content_settings',
    "method: 'POST'",
    "method: 'PATCH'",
    "method: 'DELETE'",
  ];
  for (const token of requiredAssertions) {
    assert.ok(script.includes(token), `Live contact access suite missing expected coverage token: ${token}`);
  }
});

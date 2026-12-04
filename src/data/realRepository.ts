import { calculateAuthoritativePricing, type CatalogLookup } from '../domain/pricing';
import {
  sanitizeRedirectPath,
  validatePrivateUploadFile,
  validatePublicContactSettings,
  validateQrImageMagicBytes,
} from '../domain/validation';
import type {
  AcceptQuoteInput,
  AddonDTO,
  AdminRateDraftInput,
  AdminServiceDraftInput,
  AuditEventRecord,
  AuthCapabilities,
  BusinessAssetRecord,
  BusinessProductRecord,
  BusinessProfileRecord,
  CartCalculationResult,
  CartItemInput,
  CatalogSummary,
  ConfigurePaymentMethodInput,
  ContentSettingsRecord,
  DeliveryVersionRecord,
  EngagementRequirementRecord,
  ErrorCode,
  ManagedPlanDTO,
  NotificationRecord,
  OrderPaymentInstructionDTO,
  OrderRecord,
  OrderState,
  PaymentMethodAdminConfig,
  PaymentMethodConfig,
  PaymentSubmissionRecord,
  QuoteRecord,
  RateOptionDTO,
  ReceiptRecord,
  ResultEnvelope,
  ReviewEngagementRequirementInput,
  ServiceFamilyDTO,
  SolutionDTO,
  StructuredCommercialContext,
  SubmitEngagementRequirementInput,
  SubscriptionRecord,
  SupportThreadRecord,
  UserSession,
} from '../domain/types';
import { PUBLIC_CATALOG } from './catalog.public';
import type { AdminQueuesDTO, CreateOrderInput, IRepository, SearchResultsDTO, SubmitPaymentInput } from './repository';
import { getConfiguredAuthCapabilities, getSupabaseClient } from './supabaseClient';

const PRIVATE_BUCKET = 'msit-private';

function reqId(): string {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function ok<T>(data: T): ResultEnvelope<T> {
  return { data, error: null, request_id: reqId() };
}

function fail<T>(code: ErrorCode, message: string, messageBn?: string): ResultEnvelope<T> {
  return {
    data: null,
    error: { code, message, messageBn },
    request_id: reqId(),
  };
}

function failNotConfigured<T>(customMsg?: string): ResultEnvelope<T> {
  return fail<T>(
    'NOT_CONFIGURED',
    customMsg ?? 'Production Supabase backend is not configured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    'প্রোডাকশন ব্যাকএন্ড সংযুক্ত নয়। পরিবেশ ভ্যারিয়েবল সেটআপ প্রয়োজন।',
  );
}

function mapSupabaseError<T>(error: { message?: string; code?: string } | null, fallbackMsg: string): ResultEnvelope<T> {
  const msg = error?.message ?? fallbackMsg;
  const rawCode = (error?.code ?? '').toUpperCase();
  if (msg.includes('UNAUTHENTICATED') || rawCode === 'PGRST301') {
    return fail<T>('UNAUTHENTICATED', 'Authentication required.', 'লগইন প্রয়োজন।');
  }
  if (msg.includes('FORBIDDEN') || msg.includes('MFA_REQUIRED') || rawCode === '42501') {
    return fail<T>('FORBIDDEN', msg || 'Access denied.', 'অনুমতি নেই বা MFA যাচাই প্রয়োজন।');
  }
  if (msg.includes('DUPLICATE_REFERENCE') || rawCode === '23505') {
    return fail<T>('DUPLICATE_REFERENCE', 'Transaction reference already exists in ledger.', 'রেফারেন্সটি ইতিপূর্বে ব্যবহৃত হয়েছে।');
  }
  if (msg.includes('PRICE_CHANGED')) {
    return fail<T>('PRICE_CHANGED', 'Rate or policy version changed. Refresh cart before checkout.', 'দর পরিবর্তিত হয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।');
  }
  if (msg.includes('RATE_NOT_APPROVED')) {
    return fail<T>('RATE_NOT_APPROVED', 'Selected rate is not approved for instant checkout.', 'নির্বাচিত দর তাৎক্ষণিক চেকআউটের জন্য অনুমোদিত নয়।');
  }
  if (msg.includes('INCOMPATIBLE_ADDON')) {
    return fail<T>('INCOMPATIBLE_ADDON', 'Selected add-on is incompatible with this service.', 'অ্যাড-অন এই সেবার সাথে সামঞ্জস্যপূর্ণ নয়।');
  }
  if (msg.includes('INVALID_TRANSITION')) {
    return fail<T>('INVALID_TRANSITION', msg, 'বর্তমান অবস্থায় এই পরিবর্তন অনুমোদিত নয়।');
  }
  if (msg.includes('CONFLICT')) {
    return fail<T>('CONFLICT', msg, 'তথ্যগত বিরোধ রয়েছে।');
  }
  if (msg.includes('NOT_FOUND') || rawCode === 'PGRST116') {
    return fail<T>('NOT_FOUND', 'Requested record was not found.', 'তথ্যটি পাওয়া যায়নি।');
  }
  return fail<T>('VALIDATION', msg || fallbackMsg);
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean' ? true : navigator.onLine;
}

function randomObjectKey(prefix: string, safeFileName: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}/${rand}-${safeFileName}`;
}

export class RealRepository implements IRepository {
  readonly mode = 'PRODUCTION_REAL' as const;

  getAuthCapabilities(): AuthCapabilities {
    return getConfiguredAuthCapabilities();
  }

  private async buildServerLookup(): Promise<CatalogLookup | null> {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data: rateRows, error: rateErr } = await client
      .from('rate_options_public_view')
      .select('*');
    if (rateErr || !rateRows) {
      return {
        ratesById: new Map([...PUBLIC_CATALOG.core_rate_options, ...PUBLIC_CATALOG.solutions, ...PUBLIC_CATALOG.managed_plan_tiers].map((r) => [r.id, r])),
        addonsById: new Map(PUBLIC_CATALOG.addons.map((a) => [a.id, a])),
      };
    }

    const [{ data: compatRows }, { data: solCompRows }] = await Promise.all([
      client.from('addon_compatibility').select('addon_id, parent_service_id'),
      client.from('solution_components').select('solution_id, component_rate_id, scope_key'),
    ]);
    const compatMap = new Map<string, string[]>();
    for (const c of compatRows ?? []) {
      const list = compatMap.get(c.addon_id) ?? [];
      list.push(c.parent_service_id);
      compatMap.set(c.addon_id, list);
    }
    const solMap = new Map<string, { ids: string[]; scopes: string[] }>();
    for (const sc of solCompRows ?? []) {
      const existing = solMap.get(sc.solution_id) ?? { ids: [], scopes: [] };
      existing.ids.push(sc.component_rate_id);
      if (sc.scope_key) existing.scopes.push(sc.scope_key);
      solMap.set(sc.solution_id, existing);
    }

    const ratesById = new Map<string, RateOptionDTO>();
    const addonsById = new Map<string, AddonDTO>();
    const solutionsById = new Map<string, SolutionDTO>();
    for (const row of rateRows as Array<Record<string, unknown>>) {
      const dto: RateOptionDTO = {
        id: String(row.id),
        parent_id: String(row.parent_id),
        name_en: String(row.name_en),
        name_bn: String(row.name_bn),
        mode: row.mode as RateOptionDTO['mode'],
        unit: String(row.unit),
        unit_bn: String(row.unit_bn),
        quote_basis_qty: Number(row.quote_basis_qty ?? 1),
        scope_en: String(row.scope_en ?? ''),
        scope_bn: String(row.scope_bn ?? ''),
        draftBn: Boolean(row.draft_bn ?? true),
        source_release_status: row.source_release_status as RateOptionDTO['source_release_status'],
        active: Boolean(row.active),
        price_minor: row.price_minor === null || row.price_minor === undefined ? null : Number(row.price_minor),
        currency: 'BDT',
        price_version: String(row.price_version ?? 'v1'),
        is_recurring: Boolean(row.is_recurring),
        billing_period: (row.billing_period as 'month' | 'one_time') ?? 'one_time',
        included_qty: Number(row.included_qty ?? 0),
        alias_of: row.alias_of ? String(row.alias_of) : undefined,
      };
      if (row.kind === 'ADDON') {
        addonsById.set(dto.id, {
          ...dto,
          compatible_parent_ids: compatMap.get(dto.id) ?? [],
        });
      } else {
        ratesById.set(dto.id, dto);
        if (row.kind === 'SOLUTION') {
          const comp = solMap.get(dto.id) ?? { ids: [], scopes: [] };
          solutionsById.set(dto.id, {
            ...dto,
            source_component_expression: String(row.source_component_expression ?? ''),
            component_rate_ids: comp.ids,
            scope_keys: comp.scopes,
          });
        }
      }
    }
    return { ratesById, addonsById, solutionsById };
  }

  // --- Catalog ---
  async listCatalog(): Promise<ResultEnvelope<CatalogSummary>> {
    const client = getSupabaseClient();
    if (!client) {
      // Safe public discovery: only sanitized non-priced structural catalog
      return ok(structuredClone(PUBLIC_CATALOG));
    }

    const [deptRes, svcRes, rateRes, compatRes, solRes] = await Promise.all([
      client.from('departments').select('*').order('sequence', { ascending: true }),
      client.from('service_families').select('*').neq('publication', 'ARCHIVED'),
      client.from('rate_options_public_view').select('*'),
      client.from('addon_compatibility').select('*'),
      client.from('solution_components').select('*'),
    ]);

    if (deptRes.error || svcRes.error || rateRes.error) {
      return mapSupabaseError(deptRes.error ?? svcRes.error ?? rateRes.error, 'Failed to load catalog.');
    }

    const compatMap = new Map<string, string[]>();
    for (const c of compatRes.data ?? []) {
      const list = compatMap.get(c.addon_id) ?? [];
      list.push(c.parent_service_id);
      compatMap.set(c.addon_id, list);
    }

    const solMap = new Map<string, { ids: string[]; scopes: string[] }>();
    for (const sc of solRes.data ?? []) {
      const existing = solMap.get(sc.solution_id) ?? { ids: [], scopes: [] };
      existing.ids.push(sc.component_rate_id);
      if (sc.scope_key) existing.scopes.push(sc.scope_key);
      solMap.set(sc.solution_id, existing);
    }

    const services = (svcRes.data ?? []).map((s) => ({
      id: s.id,
      department_id: s.department_id,
      name_en: s.name_en,
      name_bn: s.name_bn,
      summary_en: s.summary_en,
      summary_bn: s.summary_bn,
      draftBn: Boolean(s.draft_bn),
      availability: s.availability,
      publication: s.publication,
      slug: s.slug,
    }));

    const departments = (deptRes.data ?? []).map((d) => ({
      id: d.id,
      sequence: d.sequence,
      name_en: d.name_en,
      name_bn: d.name_bn,
      description_en: d.description_en,
      description_bn: d.description_bn,
      draftBn: Boolean(d.draft_bn),
      service_ids: services.filter((s) => s.department_id === d.id).map((s) => s.id),
    }));

    const core_rate_options: RateOptionDTO[] = [];
    const addons: AddonDTO[] = [];
    const solutions: CatalogSummary['solutions'] = [];
    const managed_plan_tiers: ManagedPlanDTO[] = [];

    for (const row of rateRes.data ?? []) {
      const base: RateOptionDTO = {
        id: row.id,
        parent_id: row.parent_id,
        name_en: row.name_en,
        name_bn: row.name_bn,
        mode: row.mode,
        unit: row.unit,
        unit_bn: row.unit_bn,
        quote_basis_qty: row.quote_basis_qty ?? 1,
        scope_en: row.scope_en ?? '',
        scope_bn: row.scope_bn ?? '',
        draftBn: Boolean(row.draft_bn),
        source_release_status: row.source_release_status,
        active: Boolean(row.active),
        price_minor: row.price_minor === null || row.price_minor === undefined ? null : Number(row.price_minor),
        currency: 'BDT',
        price_version: row.price_version ?? 'v1',
        is_recurring: Boolean(row.is_recurring),
        billing_period: row.billing_period ?? 'one_time',
        included_qty: Number(row.included_qty ?? 0),
        alias_of: row.alias_of ?? undefined,
      };
      if (row.kind === 'ADDON') {
        addons.push({ ...base, compatible_parent_ids: compatMap.get(row.id) ?? [] });
      } else if (row.kind === 'SOLUTION') {
        const comp = solMap.get(row.id) ?? { ids: [], scopes: [] };
        solutions.push({
          ...base,
          source_component_expression: String(row.source_component_expression ?? ''),
          component_rate_ids: comp.ids,
          scope_keys: comp.scopes,
        });
      } else if (row.kind === 'PLAN_TIER') {
        managed_plan_tiers.push({
          ...base,
          allowance_summary_en: String(row.allowance_summary_en ?? base.scope_en),
          allowance_summary_bn: String(row.allowance_summary_bn ?? base.scope_bn),
        });
      } else {
        core_rate_options.push(base);
      }
    }

    const planFamilyIds = Array.from(new Set(managed_plan_tiers.map((p) => p.parent_id)));
    return ok({
      departments,
      services,
      core_rate_options,
      addons,
      solutions,
      managed_plan_tiers,
      plan_family_ids: planFamilyIds,
      counts: {
        departments: departments.length,
        services: services.length,
        core_rate_options: core_rate_options.length,
        addons: addons.length,
        solutions: solutions.length,
        managed_plan_tiers: managed_plan_tiers.length,
        managed_plan_families: planFamilyIds.length,
        unique_rates: core_rate_options.length + addons.length + solutions.length + managed_plan_tiers.length,
      },
    });
  }

  async getApprovedRates() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>();
    const cat = await this.listCatalog();
    if (cat.error || !cat.data) return fail<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>('NOT_FOUND', cat.error?.message ?? 'Catalog unavailable');
    return ok({
      rates: cat.data.core_rate_options.filter((r) => r.active && r.price_minor !== null),
      addons: cat.data.addons.filter((a) => a.active && a.price_minor !== null),
      plans: cat.data.managed_plan_tiers.filter((p) => p.active && p.price_minor !== null),
    });
  }

  async listDemoRates() {
    // Production mode never loads synthetic demo rates
    return failNotConfigured<{ rates: RateOptionDTO[]; addons: AddonDTO[]; plans: ManagedPlanDTO[] }>(
      'Synthetic demo rates are disabled in production mode.',
    );
  }

  async getServiceBySlug(slug: string) {
    const cat = await this.listCatalog();
    if (cat.error || !cat.data) {
      return fail<{ service: ServiceFamilyDTO; rates: RateOptionDTO[]; compatibleAddons: AddonDTO[] }>('NOT_CONFIGURED', cat.error?.message ?? 'Catalog unavailable');
    }
    const service = cat.data.services.find((s) => s.slug === slug);
    if (!service) {
      return fail<{ service: ServiceFamilyDTO; rates: RateOptionDTO[]; compatibleAddons: AddonDTO[] }>('NOT_FOUND', `Service "${slug}" not found.`);
    }
    return ok({
      service,
      rates: cat.data.core_rate_options.filter((r) => r.parent_id === service.id),
      compatibleAddons: cat.data.addons.filter((a) => a.compatible_parent_ids.includes(service.id)),
    });
  }

  async searchCatalog(query: string, departmentId?: string): Promise<ResultEnvelope<SearchResultsDTO>> {
    const cat = await this.listCatalog();
    if (cat.error || !cat.data) return fail('NOT_CONFIGURED', cat.error?.message ?? 'Catalog unavailable');
    const q = query.trim().toLowerCase();
    const matches = (fields: Array<string | undefined>) =>
      !q || fields.some((f) => f && f.toLowerCase().includes(q));

    const deptServices = cat.data.services.filter((s) => !departmentId || departmentId === 'ALL' || s.department_id === departmentId);
    const deptSvcIds = new Set(deptServices.map((s) => s.id));
    const services = deptServices.filter((s) => matches([s.id, s.name_en, s.name_bn, s.summary_en, s.summary_bn]));
    return ok({
      services,
      core_rates: cat.data.core_rate_options.filter(
        (r) => deptSvcIds.has(r.parent_id) && matches([r.id, r.name_en, r.name_bn, r.scope_en]),
      ),
      addons: cat.data.addons.filter((a) => matches([a.id, a.name_en, a.name_bn, a.scope_en])),
      solutions: cat.data.solutions.filter((s) => matches([s.id, s.name_en, s.name_bn, s.scope_en])),
      plans: cat.data.managed_plan_tiers.filter((p) => matches([p.id, p.name_en, p.name_bn, p.scope_en])),
    });
  }

  // --- Auth & MFA ---
  async getSession(): Promise<ResultEnvelope<UserSession | null>> {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured();
    const { data, error } = await client.auth.getSession();
    if (error) return mapSupabaseError(error, 'Failed to restore session.');
    const user = data.session?.user;
    if (!user) return ok(null);

    const [profileRes, founderRes, aalRes] = await Promise.all([
      client.from('profiles').select('display_name').eq('user_id', user.id).maybeSingle(),
      client.from('founder_roles').select('user_id, active').eq('user_id', user.id).eq('active', true).maybeSingle(),
      client.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);

    const isFounder = Boolean(founderRes.data?.active);
    const currentLevel = aalRes.data?.currentLevel === 'aal2' ? 'aal2' : 'aal1';
    const nextLevel = aalRes.data?.nextLevel === 'aal2';

    return ok({
      user_id: user.id,
      email: user.email ?? '',
      display_name: profileRes.data?.display_name || user.user_metadata?.display_name || user.email?.split('@')[0] || 'Customer',
      role: isFounder ? 'FOUNDER_ADMIN' : 'CUSTOMER',
      is_demo_account: false,
      mfa_verified: currentLevel === 'aal2',
      mfa_enrolled: nextLevel || currentLevel === 'aal2',
      aal: currentLevel,
    });
  }

  async signIn(email: string, password: string): Promise<ResultEnvelope<UserSession>> {
    if (!isOnline()) return fail('OFFLINE', 'Cannot sign in while offline.', 'অফলাইন অবস্থায় লগইন করা যাবে না।');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured();
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return mapSupabaseError(error, 'Invalid email or password.');
    const sess = await this.getSession();
    if (sess.error || !sess.data) return fail('UNAUTHENTICATED', sess.error?.message ?? 'Session initialization failed.');
    return ok(sess.data);
  }

  async register(email: string, password: string, displayName: string, redirectToPath?: string) {
    if (!isOnline()) return fail<{ session: UserSession | null; emailConfirmationRequired: boolean }>('OFFLINE', 'Cannot register while offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ session: UserSession | null; emailConfirmationRequired: boolean }>();
    const safeReturnPath = redirectToPath ? sanitizeRedirectPath(redirectToPath, 'CUSTOMER') : '';
    const redirectTo =
      typeof window !== 'undefined'
        ? safeReturnPath && safeReturnPath !== '/app'
          ? `${window.location.origin}/auth/callback?redirect=${encodeURIComponent(safeReturnPath)}`
          : `${window.location.origin}/auth/callback`
        : undefined;
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: { display_name: displayName.trim() },
      },
    });
    if (error) return mapSupabaseError<{ session: UserSession | null; emailConfirmationRequired: boolean }>(error, 'Registration failed.');
    if (!data.session) {
      return ok({ session: null, emailConfirmationRequired: true });
    }
    const sess = await this.getSession();
    return ok({ session: sess.data, emailConfirmationRequired: false });
  }

  async requestPasswordReset(email: string) {
    if (!isOnline()) return fail<{ sent: boolean }>('OFFLINE', 'Offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ sent: boolean }>();
    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback?redirect=${encodeURIComponent('/reset?type=recovery')}&type=recovery`
        : undefined;
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) return mapSupabaseError<{ sent: boolean }>(error, 'Password reset failed.');
    return ok({ sent: true });
  }

  async updatePassword(newPassword: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<null>();
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) return mapSupabaseError<null>(error, 'Failed to update password.');
    return ok(null);
  }

  async exchangeAuthCallback(url: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<UserSession | null>();
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return fail<UserSession | null>('VALIDATION', 'Malformed authentication callback URL.', 'অবৈধ অথেনটিকেশন কলব্যাক লিংক।');
    }
    const hashParams = new URLSearchParams(parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash);
    const errDesc =
      parsed.searchParams.get('error_description') ||
      parsed.searchParams.get('error') ||
      hashParams.get('error_description') ||
      hashParams.get('error');
    if (errDesc) {
      return fail<UserSession | null>(
        'UNAUTHENTICATED',
        `Verification link error: ${errDesc}. Please request a new confirmation or reset link.`,
        'যাচাইকরণ লিংকের মেয়াদ উত্তীর্ণ বা অকার্যকর হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।',
      );
    }
    const code = parsed.searchParams.get('code');
    if (code) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (error) return mapSupabaseError<UserSession | null>(error, 'Failed to complete auth callback.');
    }
    return this.getSession();
  }

  async demoSignIn() {
    return failNotConfigured<UserSession>('Demo account switching is disabled in production mode.');
  }

  async signOut(): Promise<ResultEnvelope<null>> {
    const client = getSupabaseClient();
    if (!client) return ok(null);
    await client.auth.signOut();
    return ok(null);
  }

  // --- Workspace & Private Storage ---
  async getBusinessProfile(): Promise<ResultEnvelope<BusinessProfileRecord>> {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured();
    const sess = await this.getSession();
    if (!sess.data) return fail('UNAUTHENTICATED', 'Sign in required.');
    const { data, error } = await client.from('businesses').select('*').eq('owner_id', sess.data.user_id).maybeSingle();
    if (error) return mapSupabaseError(error, 'Failed to load business profile.');
    if (!data) {
      const { data: created, error: insErr } = await client
        .from('businesses')
        .insert({ owner_id: sess.data.user_id, business_name: `${sess.data.display_name} Business` })
        .select('*')
        .single();
      if (insErr || !created) return mapSupabaseError(insErr, 'Failed to initialize business profile.');
      return ok(created as BusinessProfileRecord);
    }
    return ok(data as BusinessProfileRecord);
  }

  async updateBusinessProfile(patch: Partial<Omit<BusinessProfileRecord, 'id' | 'owner_id' | 'updated_at_utc'>>) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<BusinessProfileRecord>();
    const sess = await this.getSession();
    if (!sess.data) return fail<BusinessProfileRecord>('UNAUTHENTICATED', 'Sign in required.');
    const { data, error } = await client
      .from('businesses')
      .update({
        business_name: patch.business_name,
        industry: patch.industry,
        short_description: patch.short_description,
        contact_email_placeholder: patch.contact_email_placeholder,
        contact_phone_placeholder: patch.contact_phone_placeholder,
        brand_primary_hex: patch.brand_primary_hex,
        brand_accent_hex: patch.brand_accent_hex,
      })
      .eq('owner_id', sess.data.user_id)
      .select('*')
      .single();
    if (error || !data) return mapSupabaseError<BusinessProfileRecord>(error, 'Failed to update business profile.');
    return ok(data as BusinessProfileRecord);
  }

  async listProducts() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<BusinessProductRecord[]>();
    const { data, error } = await client.from('business_products').select('*').order('created_at_utc', { ascending: false });
    if (error) return mapSupabaseError<BusinessProductRecord[]>(error, 'Failed to list products.');
    return ok((data ?? []) as BusinessProductRecord[]);
  }

  async saveProduct(product: Omit<BusinessProductRecord, 'owner_id' | 'is_synthetic'>) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<BusinessProductRecord>();
    const sess = await this.getSession();
    if (!sess.data) return fail<BusinessProductRecord>('UNAUTHENTICATED', 'Sign in required.');
    if (!product.name.trim() || !Number.isSafeInteger(product.price_minor) || product.price_minor < 0) {
      return fail<BusinessProductRecord>('VALIDATION', 'Valid product name and integer minor price required.');
    }
    const { data, error } = await client
      .from('business_products')
      .upsert({
        id: product.id && !product.id.startsWith('prod-') ? product.id : undefined,
        owner_id: sess.data.user_id,
        name: product.name.trim(),
        sku: product.sku.trim(),
        price_minor: product.price_minor,
        currency: 'BDT',
        short_note: product.short_note ?? '',
        is_synthetic: false,
      })
      .select('*')
      .single();
    if (error || !data) return mapSupabaseError<BusinessProductRecord>(error, 'Failed to save product.');
    return ok(data as BusinessProductRecord);
  }

  async deleteProduct(productId: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<null>();
    const { error } = await client.from('business_products').delete().eq('id', productId);
    if (error) return mapSupabaseError<null>(error, 'Failed to delete product.');
    return ok(null);
  }

  async listAssets() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<BusinessAssetRecord[]>();
    const { data, error } = await client.from('business_assets').select('*').order('uploaded_at_utc', { ascending: false });
    if (error) return mapSupabaseError<BusinessAssetRecord[]>(error, 'Failed to list assets.');
    return ok((data ?? []) as BusinessAssetRecord[]);
  }

  async uploadBusinessAsset(file: File, category: BusinessAssetRecord['category']) {
    if (!isOnline()) return fail<BusinessAssetRecord>('OFFLINE', 'Upload disabled while offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<BusinessAssetRecord>();
    const sess = await this.getSession();
    if (!sess.data) return fail<BusinessAssetRecord>('UNAUTHENTICATED', 'Sign in required.');

    const check = validatePrivateUploadFile(file, 'ASSET');
    if (check.ok === false) return fail<BusinessAssetRecord>('VALIDATION', check.error, check.errorBn);

    const objectKey = randomObjectKey(`owners/${sess.data.user_id}/assets`, check.safeFileName);
    const { error: uploadErr } = await client.storage.from(PRIVATE_BUCKET).upload(objectKey, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (uploadErr) return mapSupabaseError<BusinessAssetRecord>(uploadErr, 'Private storage upload failed.');

    const { data, error: dbErr } = await client
      .from('business_assets')
      .insert({
        owner_id: sess.data.user_id,
        file_name: check.safeFileName,
        mime_type: file.type || 'application/octet-stream',
        size_kb: Math.max(1, Math.round(file.size / 1024)),
        category,
        storage_object_key: objectKey,
        upload_status: 'UPLOADED',
      })
      .select('*')
      .single();

    if (dbErr || !data) {
      await client.storage.from(PRIVATE_BUCKET).remove([objectKey]);
      return mapSupabaseError<BusinessAssetRecord>(dbErr, 'Failed to persist asset metadata.');
    }
    return ok(data as BusinessAssetRecord);
  }

  async saveAssetMetadata() {
    return failNotConfigured<BusinessAssetRecord>('Use uploadBusinessAsset for real storage persistence.');
  }

  // --- Commerce ---
  async calculatePreview(items: CartItemInput[]): Promise<ResultEnvelope<CartCalculationResult>> {
    const lookup = await this.buildServerLookup();
    if (!lookup) {
      return ok(
        calculateAuthoritativePricing(items, {
          ratesById: new Map([...PUBLIC_CATALOG.core_rate_options, ...PUBLIC_CATALOG.solutions, ...PUBLIC_CATALOG.managed_plan_tiers].map((r) => [r.id, r])),
          addonsById: new Map(PUBLIC_CATALOG.addons.map((a) => [a.id, a])),
        }),
      );
    }
    return ok(calculateAuthoritativePricing(items, lookup));
  }

  async listPaymentMethods() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<PaymentMethodConfig[]>();
    const { data, error } = await client.from('payment_methods_authorized_view').select('*');
    if (error) return mapSupabaseError<PaymentMethodConfig[]>(error, 'Failed to load payment methods.');
    return ok((data ?? []) as PaymentMethodConfig[]);
  }

  async getOrderPaymentInstructions(orderId: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<OrderPaymentInstructionDTO[]>();
    const { data, error } = await client.rpc('rpc_get_order_payment_instructions', {
      p_order_id: orderId,
    });
    if (error) return mapSupabaseError<OrderPaymentInstructionDTO[]>(error, 'Failed to load authorized payment instructions.');
    return ok((Array.isArray(data) ? data : []) as OrderPaymentInstructionDTO[]);
  }

  async requestQuote(items: CartItemInput[], briefNotes: string, commercialContext?: StructuredCommercialContext) {
    if (!isOnline()) return fail<QuoteRecord>('OFFLINE', 'Quote request disabled offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<QuoteRecord>();
    const { data, error } = await client.rpc('rpc_request_quote', {
      p_items: items,
      p_brief_notes: briefNotes.trim(),
      p_commercial_context: commercialContext ?? {},
    });
    if (error || !data) return mapSupabaseError<QuoteRecord>(error, 'Failed to submit quote.');
    return ok(data as QuoteRecord);
  }

  async listQuotes() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<QuoteRecord[]>();
    const { data, error } = await client.from('quotes').select('*').order('created_at_utc', { ascending: false });
    if (error) return mapSupabaseError<QuoteRecord[]>(error, 'Failed to load quotes.');
    return ok((data ?? []) as QuoteRecord[]);
  }

  async acceptQuote(quoteId: string, input: AcceptQuoteInput) {
    if (!isOnline()) return fail<OrderRecord>('OFFLINE', 'Offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<OrderRecord>();
    if (!input.policy_accepted) {
      return fail<OrderRecord>('VALIDATION', 'Explicit policy consent is required to accept a quote.', 'কোটেশন গ্রহণের জন্য নীতিমালায় সম্মতি আবশ্যক।');
    }
    const { data, error } = await client.rpc('rpc_accept_quote', {
      p_quote_id: quoteId,
      p_policy_accepted: input.policy_accepted,
      p_policy_version: input.policy_version,
      p_expected_offer_version: input.expected_offer_version ?? null,
      p_expected_amount_minor: input.expected_amount_minor ?? null,
      p_idempotency_key: input.idempotency_key ?? `qt-${quoteId}`,
    });
    if (error || !data) return mapSupabaseError<OrderRecord>(error, 'Failed to accept quote.');
    return ok(data as OrderRecord);
  }

  async createOrder(input: CreateOrderInput) {
    if (!isOnline()) return fail<OrderRecord>('OFFLINE', 'Checkout disabled offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<OrderRecord>();
    const { data, error } = await client.rpc('rpc_create_order', {
      p_items: input.items,
      p_brief_summary: input.brief_summary.trim(),
      p_policy_accepted: input.policy_accepted,
      p_policy_version: input.policy_version,
      p_idempotency_key: input.idempotency_key ?? `ord-${Date.now().toString(36)}`,
      p_commercial_context: input.commercial_context ?? {},
    });
    if (error || !data) return mapSupabaseError<OrderRecord>(error, 'Order creation failed.');
    return ok(data as OrderRecord);
  }

  async uploadPaymentProof(orderId: string, file: File) {
    if (!isOnline()) return fail<{ object_key: string; file_name: string }>('OFFLINE', 'Upload disabled offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ object_key: string; file_name: string }>();
    const sess = await this.getSession();
    if (!sess.data) return fail<{ object_key: string; file_name: string }>('UNAUTHENTICATED', 'Sign in required.');

    const check = validatePrivateUploadFile(file, 'PROOF');
    if (check.ok === false) return fail<{ object_key: string; file_name: string }>('VALIDATION', check.error, check.errorBn);

    const objectKey = randomObjectKey(`owners/${sess.data.user_id}/orders/${orderId}/proofs`, check.safeFileName);
    const { error } = await client.storage.from(PRIVATE_BUCKET).upload(objectKey, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (error) return mapSupabaseError<{ object_key: string; file_name: string }>(error, 'Proof upload failed.');
    return ok({ object_key: objectKey, file_name: check.safeFileName });
  }

  async submitPayment(input: SubmitPaymentInput) {
    if (!isOnline()) return fail<PaymentSubmissionRecord>('OFFLINE', 'Payment submission disabled offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<PaymentSubmissionRecord>();
    const { data, error } = await client.rpc('rpc_submit_payment', {
      p_order_id: input.order_id,
      p_method_id: input.method_id,
      p_reference_raw: input.reference_raw,
      p_submitted_amount_minor: input.submitted_amount_minor,
      p_proof_file_name: input.proof_file_name ?? null,
      p_proof_object_key: input.proof_object_key ?? null,
      p_idempotency_key: input.idempotency_key,
    });
    if (error || !data) return mapSupabaseError<PaymentSubmissionRecord>(error, 'Payment submission failed.');
    return ok(data as PaymentSubmissionRecord);
  }

  async listOrders() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<OrderRecord[]>();
    const { data, error } = await client
      .from('orders')
      .select('*, events:order_events(*), deliveries:delivery_versions(*), requirements:engagement_requirements(*)')
      .order('created_at_utc', { ascending: false });
    if (error) return mapSupabaseError<OrderRecord[]>(error, 'Failed to list orders.');
    return ok((data ?? []) as OrderRecord[]);
  }

  async getOrder(orderId: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ order: OrderRecord; payments: PaymentSubmissionRecord[]; receipts: ReceiptRecord[] }>();
    const [ordRes, payRes, rcptRes] = await Promise.all([
      client
        .from('orders')
        .select('*, events:order_events(*), deliveries:delivery_versions(*), requirements:engagement_requirements(*)')
        .eq('id', orderId)
        .single(),
      client.from('payment_submissions').select('*').eq('order_id', orderId).order('submitted_at_utc', { ascending: false }),
      client.from('receipts').select('*').eq('order_id', orderId).order('issued_at_utc', { ascending: false }),
    ]);
    if (ordRes.error || !ordRes.data) {
      return mapSupabaseError<{ order: OrderRecord; payments: PaymentSubmissionRecord[]; receipts: ReceiptRecord[] }>(ordRes.error, 'Order not found.');
    }
    return ok({
      order: ordRes.data as OrderRecord,
      payments: (payRes.data ?? []) as PaymentSubmissionRecord[],
      receipts: (rcptRes.data ?? []) as ReceiptRecord[],
    });
  }

  async submitEngagementRequirement(input: SubmitEngagementRequirementInput) {
    if (!isOnline()) return fail<EngagementRequirementRecord>('OFFLINE', 'Requirement submission disabled offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<EngagementRequirementRecord>();
    const { data, error } = await client.rpc('rpc_submit_engagement_requirement', {
      p_requirement_id: input.requirement_id,
      p_submission_note: input.submission_note.trim(),
      p_linked_asset_id: input.linked_asset_id ?? null,
      p_linked_product_ids: input.linked_product_ids ?? [],
    });
    if (error || !data) return mapSupabaseError<EngagementRequirementRecord>(error, 'Failed to submit onboarding requirement.');
    return ok(data as EngagementRequirementRecord);
  }

  async submitDeliveryFeedback(orderId: string, deliveryId: string, decision: 'APPROVED' | 'REVISION_REQUESTED', feedback: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<OrderRecord>();
    const { data, error } = await client.rpc('rpc_submit_delivery_feedback', {
      p_order_id: orderId,
      p_delivery_id: deliveryId,
      p_decision: decision,
      p_feedback: feedback.trim(),
    });
    if (error || !data) return mapSupabaseError<OrderRecord>(error, 'Failed to submit delivery review.');
    return ok(data as OrderRecord);
  }

  async requestDownloadUrl(orderId: string, deliveryId: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ url: string; fileName: string; isSampleOnly: boolean }>();
    const { data, error } = await client.functions.invoke('private-file-access', {
      body: { purpose: 'DELIVERY', order_id: orderId, delivery_id: deliveryId },
    });
    if (error || !data?.url) {
      return mapSupabaseError<{ url: string; fileName: string; isSampleOnly: boolean }>(error, 'Failed to sign private download URL.');
    }
    return ok({
      url: String(data.url),
      fileName: String(data.fileName ?? 'deliverable'),
      isSampleOnly: false,
    });
  }

  async requestPaymentProofUrl(paymentId: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ url: string; fileName: string; isSampleOnly: boolean }>();
    const { data, error } = await client.functions.invoke('private-file-access', {
      body: { purpose: 'PROOF', payment_id: paymentId },
    });
    if (error || !data?.url) {
      return mapSupabaseError<{ url: string; fileName: string; isSampleOnly: boolean }>(
        error,
        'Failed to sign private payment proof URL.',
      );
    }
    return ok({
      url: String(data.url),
      fileName: String(data.fileName ?? 'payment-proof'),
      isSampleOnly: false,
    });
  }

  async listSubscriptions() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SubscriptionRecord[]>();
    const { data, error } = await client
      .from('subscriptions')
      .select('*, cycles:subscription_billing_cycles(*), renewal_requests(renewal_order_id, status)')
      .order('created_at_utc', { ascending: false });
    if (error) return mapSupabaseError<SubscriptionRecord[]>(error, 'Failed to list subscriptions.');
    const mapped = (data ?? []).map((row: Record<string, unknown>) => {
      const rrs = Array.isArray(row.renewal_requests) ? (row.renewal_requests as Array<{ renewal_order_id?: string; status?: string }>) : [];
      const pending = rrs.find((r) => r.status === 'PENDING');
      return {
        ...(row as unknown as SubscriptionRecord),
        pending_renewal_order_id: pending?.renewal_order_id ?? null,
      };
    });
    return ok(mapped);
  }

  async requestSubscriptionRenewal(
    subscriptionId: string,
    input: { policy_accepted: boolean; policy_version: string; idempotency_key?: string },
  ) {
    if (!isOnline()) return fail<SubscriptionRecord>('OFFLINE', 'Renewal request disabled offline.');
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SubscriptionRecord>();
    const { data, error } = await client.rpc('rpc_request_subscription_renewal', {
      p_subscription_id: subscriptionId,
      p_policy_accepted: input.policy_accepted,
      p_policy_version: input.policy_version,
      p_idempotency_key: input.idempotency_key ?? null,
    });
    if (error || !data) return mapSupabaseError<SubscriptionRecord>(error, 'Failed to request renewal.');
    return ok(data as SubscriptionRecord);
  }

  async listNotifications() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<NotificationRecord[]>();
    const { data, error } = await client.from('notifications').select('*').order('created_at_utc', { ascending: false });
    if (error) return mapSupabaseError<NotificationRecord[]>(error, 'Failed to load notifications.');
    return ok((data ?? []) as NotificationRecord[]);
  }

  async markNotificationRead(notificationId: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<NotificationRecord>();
    const { data, error } = await client
      .from('notifications')
      .update({ read_at_utc: new Date().toISOString() })
      .eq('id', notificationId)
      .select('*')
      .single();
    if (error || !data) return mapSupabaseError<NotificationRecord>(error, 'Failed to mark notification read.');
    return ok(data as NotificationRecord);
  }

  async listSupportThreads() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SupportThreadRecord[]>();
    const { data, error } = await client
      .from('support_threads')
      .select('*, messages:support_messages(*)')
      .order('updated_at_utc', { ascending: false });
    if (error) return mapSupabaseError<SupportThreadRecord[]>(error, 'Failed to load support threads.');
    return ok((data ?? []) as SupportThreadRecord[]);
  }

  async createSupportThread(subject: string, body: string, relatedOrderId?: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SupportThreadRecord>();
    const { data, error } = await client.rpc('rpc_create_support_thread', {
      p_subject: subject.trim(),
      p_body: body.trim(),
      p_related_order_id: relatedOrderId ?? null,
    });
    if (error || !data) return mapSupabaseError<SupportThreadRecord>(error, 'Failed to create support thread.');
    return ok(data as SupportThreadRecord);
  }

  async replySupportThread(threadId: string, body: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SupportThreadRecord>();
    const { data, error } = await client.rpc('rpc_reply_support_thread', {
      p_thread_id: threadId,
      p_body: body.trim(),
    });
    if (error || !data) return mapSupabaseError<SupportThreadRecord>(error, 'Failed to send reply.');
    return ok(data as SupportThreadRecord);
  }

  async getContentSettings() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<ContentSettingsRecord>();
    const { data, error } = await client.from('content_settings_public_view').select('*').limit(1).single();
    if (error || !data) return mapSupabaseError<ContentSettingsRecord>(error, 'Failed to load site content & policy.');
    return ok(data as ContentSettingsRecord);
  }

  // --- Founder Admin (Requires FOUNDER_ADMIN + AAL2 enforced on server) ---
  async adminListQueues(): Promise<ResultEnvelope<AdminQueuesDTO>> {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured();
    const sess = await this.getSession();
    if (!sess.data || sess.data.role !== 'FOUNDER_ADMIN') {
      return fail('FORBIDDEN', 'Founder admin privileges required.');
    }
    const [ordRes, payRes, rcptRes, qtRes, subRes, bizRes, audRes, supRes, ledgerRes] = await Promise.all([
      client.from('orders').select('*, events:order_events(*), deliveries:delivery_versions(*), requirements:engagement_requirements(*)').order('created_at_utc', { ascending: false }),
      client.from('payment_submissions').select('*').order('submitted_at_utc', { ascending: false }),
      client.from('receipts').select('*').order('issued_at_utc', { ascending: false }),
      client.from('quotes').select('*').order('created_at_utc', { ascending: false }),
      client.from('subscriptions').select('*, cycles:subscription_billing_cycles(*), renewal_requests(renewal_order_id, status)').order('created_at_utc', { ascending: false }),
      client.from('businesses').select('owner_id, business_name'),
      client.from('audit_events').select('*').order('created_at_utc', { ascending: false }).limit(200),
      client.from('support_threads').select('*, messages:support_messages(*)').order('updated_at_utc', { ascending: false }),
      client.from('verified_ledger_entries').select('entry_type, amount_minor'),
    ]);
    if (ordRes.error || payRes.error || rcptRes.error) {
      return mapSupabaseError(ordRes.error ?? payRes.error ?? rcptRes.error, 'Failed to load admin queues.');
    }
    const orders = (ordRes.data ?? []) as OrderRecord[];
    const payments = (payRes.data ?? []) as PaymentSubmissionRecord[];
    const receipts = (rcptRes.data ?? []) as ReceiptRecord[];
    const quotes = (qtRes.data ?? []) as QuoteRecord[];
    const subscriptions = (subRes.data ?? []).map((row: Record<string, unknown>) => {
      const rrs = Array.isArray(row.renewal_requests) ? (row.renewal_requests as Array<{ renewal_order_id?: string; status?: string }>) : [];
      const pending = rrs.find((r) => r.status === 'PENDING');
      return {
        ...(row as unknown as SubscriptionRecord),
        pending_renewal_order_id: pending?.renewal_order_id ?? null,
      };
    });
    const support_threads = (supRes.data ?? []) as SupportThreadRecord[];
    const audit_events = (audRes.data ?? []) as AuditEventRecord[];

    const customerMap = new Map<string, { user_id: string; business_name: string; orders_count: number; verified_paid_minor: number }>();
    for (const b of bizRes.data ?? []) {
      customerMap.set(b.owner_id, { user_id: b.owner_id, business_name: b.business_name, orders_count: 0, verified_paid_minor: 0 });
    }
    for (const o of orders) {
      const cur = customerMap.get(o.owner_id) ?? { user_id: o.owner_id, business_name: o.business_name, orders_count: 0, verified_paid_minor: 0 };
      cur.orders_count += 1;
      cur.verified_paid_minor += o.verified_paid_minor;
      customerMap.set(o.owner_id, cur);
    }

    const grossVerified = receipts.reduce((s, r) => s + r.verified_amount_minor, 0);
    const refundedTotal = (ledgerRes.data ?? [])
      .filter((e: { entry_type: string }) => e.entry_type === 'DEBIT_REFUND')
      .reduce((s: number, e: { amount_minor: number }) => s + Number(e.amount_minor ?? 0), 0);

    return ok({
      orders,
      payments,
      receipts,
      quotes,
      subscriptions,
      support_threads,
      customers: Array.from(customerMap.values()),
      audit_events,
      metrics: {
        verified_revenue_minor: grossVerified,
        refunded_total_minor: refundedTotal,
        net_verified_revenue_minor: Math.max(0, grossVerified - refundedTotal),
        pending_review_minor: payments.filter((p) => p.status === 'SUBMITTED' || p.status === 'UNDER_REVIEW').reduce((s, p) => s + p.submitted_amount_minor, 0),
        unpaid_balance_minor: orders.filter((o) => o.state !== 'CANCELLED').reduce((s, o) => s + o.balance_due_minor, 0),
        total_orders: orders.length,
        active_subscriptions: subscriptions.filter((s) => s.status === 'ACTIVE').length,
      },
    });
  }

  async adminApprovePayment(paymentId: string, verifiedAmountMinor: number, ledgerNote: string, idempotencyKey?: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>();
    const { data, error } = await client.rpc('rpc_admin_verify_payment', {
      p_payment_id: paymentId,
      p_verified_amount_minor: verifiedAmountMinor,
      p_ledger_note: ledgerNote.trim(),
      p_idempotency_key: idempotencyKey ?? null,
    });
    if (error || !data) return mapSupabaseError<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(error, 'Failed to verify payment.');
    return ok(data as { payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord });
  }

  async adminRejectPayment(paymentId: string, reason: string, idempotencyKey?: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ payment: PaymentSubmissionRecord; order: OrderRecord }>();
    const { data, error } = await client.rpc('rpc_admin_reject_payment', {
      p_payment_id: paymentId,
      p_reason: reason.trim(),
      p_idempotency_key: idempotencyKey ?? null,
    });
    if (error || !data) return mapSupabaseError<{ payment: PaymentSubmissionRecord; order: OrderRecord }>(error, 'Failed to reject payment.');
    return ok(data as { payment: PaymentSubmissionRecord; order: OrderRecord });
  }

  async adminRefundPayment(
    paymentId: string,
    refundAmountMinor: number,
    reason: string,
    refundReference = '',
    idempotencyKey?: string,
  ) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<{ payment: PaymentSubmissionRecord; order: OrderRecord }>();
    const { data, error } = await client.rpc('rpc_admin_refund_payment', {
      p_payment_id: paymentId,
      p_refund_amount_minor: refundAmountMinor,
      p_reason: reason.trim(),
      p_refund_reference: refundReference.trim(),
      p_idempotency_key: idempotencyKey ?? null,
    });
    if (error || !data) return mapSupabaseError<{ payment: PaymentSubmissionRecord; order: OrderRecord }>(error, 'Failed to record refund.');
    return ok(data as { payment: PaymentSubmissionRecord; order: OrderRecord });
  }

  async adminUpdateOrderState(orderId: string, nextState: OrderState, reason: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<OrderRecord>();
    const { data, error } = await client.rpc('rpc_admin_update_order_state', {
      p_order_id: orderId,
      p_next_state: nextState,
      p_reason: reason.trim(),
    });
    if (error || !data) return mapSupabaseError<OrderRecord>(error, 'Order transition failed.');
    return ok(data as OrderRecord);
  }

  async adminPublishDelivery(
    orderId: string,
    versionLabel: string,
    file: File | null,
    fileNameFallback: string,
    notes: string,
    idempotencyKey?: string,
  ) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<DeliveryVersionRecord>();
    if (!file) {
      return fail<DeliveryVersionRecord>('VALIDATION', 'A real deliverable file upload is required in production mode.');
    }
    const check = validatePrivateUploadFile(file, 'DELIVERY');
    if (check.ok === false) return fail<DeliveryVersionRecord>('VALIDATION', check.error, check.errorBn);

    const objectKey = randomObjectKey(`deliveries/${orderId}`, check.safeFileName);
    const { error: upErr } = await client.storage.from(PRIVATE_BUCKET).upload(objectKey, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (upErr) return mapSupabaseError<DeliveryVersionRecord>(upErr, 'Deliverable storage upload failed.');

    const { data, error } = await client.rpc('rpc_admin_publish_delivery', {
      p_order_id: orderId,
      p_version_label: versionLabel.trim(),
      p_file_name: check.safeFileName || fileNameFallback,
      p_file_size_bytes: file.size,
      p_storage_object_key: objectKey,
      p_notes: notes.trim(),
      p_idempotency_key: idempotencyKey ?? null,
    });
    if (error || !data) {
      await client.storage.from(PRIVATE_BUCKET).remove([objectKey]);
      return mapSupabaseError<DeliveryVersionRecord>(error, 'Delivery publish failed.');
    }
    return ok(data as DeliveryVersionRecord);
  }

  async adminActivatePlan(subscriptionId: string, idempotencyKey?: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SubscriptionRecord>();
    const { data, error } = await client.rpc('rpc_admin_activate_subscription', {
      p_subscription_id: subscriptionId,
      p_idempotency_key: idempotencyKey ?? null,
    });
    if (error || !data) return mapSupabaseError<SubscriptionRecord>(error, 'Failed to activate subscription.');
    return ok(data as SubscriptionRecord);
  }

  async adminReconcileSubscriptionEntitlement(
    subscriptionId: string,
    action: 'APPROVE_EXCEPTION' | 'SUSPEND_ACCESS' | 'CANCEL_SUBSCRIPTION' | 'RESTORE_ACTIVE',
    reason: string,
  ) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SubscriptionRecord>();
    const { data, error } = await client.rpc('rpc_admin_reconcile_subscription_entitlement', {
      p_subscription_id: subscriptionId,
      p_action: action,
      p_reason: reason.trim(),
    });
    if (error || !data) return mapSupabaseError<SubscriptionRecord>(error, 'Failed to reconcile subscription entitlement.');
    return ok(data as SubscriptionRecord);
  }

  async adminListRateDrafts(): Promise<ResultEnvelope<RateOptionDTO[]>> {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<RateOptionDTO[]>();
    const { data, error } = await client.from('rate_options').select('*').order('id', { ascending: true });
    if (error) {
      return mapSupabaseError<RateOptionDTO[]>(error, 'Failed to load founder rate drafts.');
    }
    const rows = (data ?? []).map((row) => ({
      id: row.id,
      parent_id: row.parent_id,
      name_en: row.name_en,
      name_bn: row.name_bn,
      mode: row.mode,
      unit: row.unit,
      unit_bn: row.unit_bn,
      quote_basis_qty: row.quote_basis_qty ?? 1,
      scope_en: row.scope_en ?? '',
      scope_bn: row.scope_bn ?? '',
      draftBn: Boolean(row.draft_bn),
      source_release_status: row.source_release_status,
      active: Boolean(row.active),
      price_minor: row.price_minor === null || row.price_minor === undefined ? null : Number(row.price_minor),
      currency: 'BDT' as const,
      price_version: row.price_version ?? 'v1',
      is_recurring: Boolean(row.is_recurring),
      billing_period: row.billing_period ?? 'one_time',
      included_qty: Number(row.included_qty ?? 0),
      alias_of: row.alias_of ?? undefined,
    }));
    return ok(rows);
  }

  async adminUpdateRateDraft(input: AdminRateDraftInput) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<RateOptionDTO>();
    if (!input.expected_price_version || !input.expected_price_version.trim()) {
      return fail<RateOptionDTO>('VALIDATION', 'expected_price_version is required for founder rate updates.');
    }
    const { data, error } = await client.rpc('rpc_admin_upsert_rate_draft', {
      p_rate_id: input.rate_id,
      p_price_minor: input.price_minor,
      p_active: input.active,
      p_release_status: input.source_release_status,
      p_scope_en: input.scope_en ?? null,
      p_scope_bn: input.scope_bn ?? null,
      p_draft_bn: input.draftBn ?? null,
      p_expected_price_version: input.expected_price_version,
    });
    if (error || !data) return mapSupabaseError<RateOptionDTO>(error, 'Failed to update rate.');
    return ok(data as RateOptionDTO);
  }

  /** @deprecated Compatibility alias — use adminListRateDrafts() */
  async adminListCatalogDrafts(): Promise<ResultEnvelope<RateOptionDTO[]>> {
    return this.adminListRateDrafts();
  }

  async adminUpdateServiceDraft(input: AdminServiceDraftInput) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<ServiceFamilyDTO>();
    const { data, error } = await client.rpc('rpc_admin_upsert_service_draft', {
      p_service_id: input.service_id,
      p_availability: input.availability,
      p_publication: input.publication,
      p_summary_en: input.summary_en ?? null,
      p_summary_bn: input.summary_bn ?? null,
      p_draft_bn: input.draftBn ?? null,
    });
    if (error || !data) return mapSupabaseError<ServiceFamilyDTO>(error, 'Failed to update service.');
    return ok(data as ServiceFamilyDTO);
  }

  async adminGetContentSettings() {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<ContentSettingsRecord>();
    const sess = await this.getSession();
    if (!sess.data || sess.data.role !== 'FOUNDER_ADMIN') {
      return fail<ContentSettingsRecord>('FORBIDDEN', 'Founder admin privileges required.');
    }
    const { data, error } = await client.rpc('rpc_admin_get_content');
    if (error || !data) return mapSupabaseError<ContentSettingsRecord>(error, 'Failed to load admin content settings.');
    return ok(data as ContentSettingsRecord);
  }

  async adminSaveContent(settings: ContentSettingsRecord) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<ContentSettingsRecord>();
    const check = validatePublicContactSettings(settings);
    if (check.ok === false) {
      return fail<ContentSettingsRecord>('VALIDATION', check.error, check.errorBn);
    }
    const sanitizedSettings: ContentSettingsRecord = {
      ...settings,
      public_contact_enabled: check.enabled,
      public_contact_email: check.email,
      public_contact_whatsapp_url: check.whatsappUrl,
      public_contact_hours: check.hours,
    };
    const { data, error } = await client.rpc('rpc_admin_save_content', { p_settings: sanitizedSettings });
    if (error || !data) return mapSupabaseError<ContentSettingsRecord>(error, 'Failed to save content settings.');
    return ok(data as ContentSettingsRecord);
  }

  async adminListPaymentMethodConfigs(): Promise<ResultEnvelope<PaymentMethodAdminConfig[]>> {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured();
    const [cfgRes, secRes] = await Promise.all([
      client.from('payment_method_configs').select('*').order('id'),
      client.from('payment_method_secrets').select('*'),
    ]);
    if (cfgRes.error || secRes.error) {
      return mapSupabaseError(cfgRes.error ?? secRes.error, 'Failed to load payment method configs.');
    }
    const secMap = new Map<string, Record<string, unknown>>();
    for (const s of (secRes.data ?? []) as Array<Record<string, unknown>>) {
      secMap.set(String(s.method_id), s);
    }
    const merged: PaymentMethodAdminConfig[] = ((cfgRes.data ?? []) as PaymentMethodConfig[]).map((c) => {
      const sec = secMap.get(c.id);
      return {
        ...c,
        account_type: (sec?.account_type as PaymentMethodAdminConfig['account_type']) ?? 'MERCHANT',
        destination_account: String(sec?.destination_account ?? ''),
        destination_wallet_masked: String(sec?.destination_wallet_masked ?? ''),
        destination_instructions_en: String(sec?.destination_instructions_en ?? c.account_hint_en ?? ''),
        destination_instructions_bn: String(sec?.destination_instructions_bn ?? c.account_hint_bn ?? ''),
        qr_object_key: sec?.qr_object_key ? String(sec.qr_object_key) : null,
        founder_terms_confirmed: Boolean(sec?.founder_terms_confirmed ?? false),
      };
    });
    return ok(merged);
  }

  async adminUploadPaymentQr(
    methodId: PaymentMethodConfig['id'],
    file: File,
  ): Promise<ResultEnvelope<{ object_key: string; file_name: string }>> {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured();
    if (!isOnline()) return fail('OFFLINE', 'Upload requires internet connectivity.', 'ইন্টারনেট সংযোগ প্রয়োজন।');
    const sess = await this.getSession();
    if (!sess.data || sess.data.role !== 'FOUNDER_ADMIN') {
      return fail('FORBIDDEN', 'Founder admin privileges required.');
    }
    const check = validatePrivateUploadFile(file, 'PAYMENT_QR');
    if (check.ok === false) return fail('VALIDATION', check.error, check.errorBn);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const magic = validateQrImageMagicBytes(bytes, file.type);
    if (magic.ok === false) return fail('VALIDATION', magic.error, magic.errorBn);

    if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
      return fail('VALIDATION', 'Cryptographic UUID generator is required for private QR uploads.');
    }
    const nonce = crypto.randomUUID();
    const objectKey = `payment-qr/${methodId}-${Date.now()}-${nonce}-${check.safeFileName}`;
    const { error: upErr } = await client.storage.from(PRIVATE_BUCKET).upload(objectKey, file, {
      contentType: file.type || 'image/png',
      upsert: false,
    });
    if (upErr) return mapSupabaseError(upErr, 'Payment QR upload failed.');

    const { data: valData, error: valErr } = await client.functions.invoke('validate-payment-qr', {
      body: { method_id: methodId, object_key: objectKey },
    });
    if (valErr || !(valData as { validated?: boolean } | null)?.validated) {
      await client.storage.from(PRIVATE_BUCKET).remove([objectKey]);
      return fail(
        'VALIDATION',
        valErr?.message || 'Trusted backend QR validation rejected this image.',
        'সার্ভার-স্তরের QR ইমেজ যাচাই ব্যর্থ হয়েছে। একটি বৈধ PNG ছবি দিন।',
      );
    }

    return ok({ object_key: objectKey, file_name: check.safeFileName });
  }

  async adminConfigurePaymentMethod(input: ConfigurePaymentMethodInput): Promise<ResultEnvelope<PaymentMethodAdminConfig>> {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured();
    const { data, error } = await client.rpc('rpc_admin_configure_payment_method', {
      p_method_id: input.method_id,
      p_account_type: input.account_type,
      p_destination_account: input.destination_account.trim(),
      p_account_hint_en: input.account_hint_en.trim(),
      p_account_hint_bn: input.account_hint_bn.trim(),
      p_instructions_en: input.instructions_en.trim(),
      p_instructions_bn: input.instructions_bn.trim(),
      p_qr_object_key: input.qr_object_key ?? null,
      p_founder_terms_confirmed: input.founder_terms_confirmed,
      p_enabled: input.enabled,
    });
    if (error || !data) return mapSupabaseError<PaymentMethodAdminConfig>(error, 'Failed to configure payment method.');
    return ok(data as PaymentMethodAdminConfig);
  }

  /** @deprecated Compatibility alias — use adminUploadPaymentQr() */
  async adminUploadPaymentReceiverQr(methodId: PaymentMethodConfig['id'], file: File): Promise<ResultEnvelope<{ object_key: string }>> {
    const res = await this.adminUploadPaymentQr(methodId, file);
    if (res.error || !res.data) {
      return { data: null, error: res.error, request_id: res.request_id };
    }
    return ok({ object_key: res.data.object_key });
  }

  async adminTogglePaymentMethod(methodId: PaymentMethodConfig['id'], enabled: boolean) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<PaymentMethodConfig[]>();
    const { data, error } = await client.rpc('rpc_admin_toggle_payment_method', {
      p_method_id: methodId,
      p_enabled: enabled,
    });
    if (error || !data) return mapSupabaseError<PaymentMethodConfig[]>(error, 'Failed to update payment method.');
    return ok(data as PaymentMethodConfig[]);
  }

  async adminReplySupportThread(threadId: string, body: string) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<SupportThreadRecord>();
    const { data, error } = await client.rpc('rpc_reply_support_thread', {
      p_thread_id: threadId,
      p_body: body.trim(),
    });
    if (error || !data) return mapSupabaseError<SupportThreadRecord>(error, 'Failed to reply.');
    return ok(data as SupportThreadRecord);
  }

  async adminOfferQuote(quoteId: string, amountMinor: number, offerNotes: string, expiryDays = 14) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<QuoteRecord>();
    const { data, error } = await client.rpc('rpc_admin_offer_quote', {
      p_quote_id: quoteId,
      p_offered_amount_minor: amountMinor,
      p_offer_notes: offerNotes.trim(),
      p_expiry_days: expiryDays,
    });
    if (error || !data) return mapSupabaseError<QuoteRecord>(error, 'Failed to offer quote.');
    return ok(data as QuoteRecord);
  }

  async adminReviewEngagementRequirement(input: ReviewEngagementRequirementInput) {
    const client = getSupabaseClient();
    if (!client) return failNotConfigured<EngagementRequirementRecord>();
    const { data, error } = await client.rpc('rpc_admin_review_engagement_requirement', {
      p_requirement_id: input.requirement_id,
      p_decision: input.decision,
      p_review_note: (input.review_note ?? '').trim(),
    });
    if (error || !data) return mapSupabaseError<EngagementRequirementRecord>(error, 'Failed to review engagement requirement.');
    return ok(data as EngagementRequirementRecord);
  }

  // Deprecated demo wrappers stay permanently disabled in production mode
  async adminApproveDemoPayment() {
    return failNotConfigured<{ payment: PaymentSubmissionRecord; receipt: ReceiptRecord; order: OrderRecord }>(
      'Demo verification is disabled in production mode. Use adminApprovePayment.',
    );
  }

  async adminRejectDemoPayment() {
    return failNotConfigured<{ payment: PaymentSubmissionRecord; order: OrderRecord }>(
      'Demo rejection is disabled in production mode. Use adminRejectPayment.',
    );
  }

  async adminPublishDemoDelivery() {
    return failNotConfigured<DeliveryVersionRecord>(
      'Demo delivery publishing is disabled in production mode. Use adminPublishDelivery.',
    );
  }

  async adminActivateDemoPlan() {
    return failNotConfigured<SubscriptionRecord>(
      'Demo plan activation is disabled in production mode. Use adminActivatePlan.',
    );
  }
}

export const realRepository: IRepository = new RealRepository();

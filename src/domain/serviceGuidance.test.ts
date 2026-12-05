import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_CATALOG } from '../data/catalog.public';
import { getServiceGuidance } from './serviceGuidance';

test('getServiceGuidance returns valid non-empty bilingual guidance for every canonical service family', () => {
  assert.equal(PUBLIC_CATALOG.services.length, 39);
  for (const svc of PUBLIC_CATALOG.services) {
    const rate = PUBLIC_CATALOG.core_rate_options.find((r) => r.parent_id === svc.id) ?? null;
    const guidance = getServiceGuidance(svc, rate);
    assert.ok(guidance.fit_en.length > 20, `Missing fit_en for ${svc.id}`);
    assert.ok(guidance.fit_bn.length > 20, `Missing fit_bn for ${svc.id}`);
    assert.ok(guidance.deliverables_en.length >= 2, `Missing deliverables_en for ${svc.id}`);
    assert.ok(guidance.exclusions_en.length >= 1, `Missing exclusions_en for ${svc.id}`);
    assert.ok(guidance.required_inputs_en.length >= 2, `Missing required_inputs_en for ${svc.id}`);
    assert.ok(guidance.faqs.length >= 1, `Missing FAQs for ${svc.id}`);
  }
});

test('getServiceGuidance separates W03 storefront SKU inputs from non-storefront services', () => {
  const w03 = PUBLIC_CATALOG.services.find((s) => s.id === 'W03')!;
  const w03Guidance = getServiceGuidance(w03, null);
  assert.ok(w03Guidance.required_inputs_en.some((line) => /SKU/i.test(line)));

  const s01 = PUBLIC_CATALOG.services.find((s) => s.id === 'S01')!;
  const s01Guidance = getServiceGuidance(s01, null);
  assert.ok(s01Guidance.required_inputs_en.some((line) => /no logo or SKUs/i.test(line)));

  const d02 = PUBLIC_CATALOG.services.find((s) => s.id === 'D02')!;
  const d02Guidance = getServiceGuidance(d02, null);
  assert.ok(d02Guidance.required_inputs_en.some((line) => /no e-commerce SKUs/i.test(line)));

  const t01 = PUBLIC_CATALOG.services.find((s) => s.id === 'T01')!;
  const t01Guidance = getServiceGuidance(t01, null);
  assert.ok(t01Guidance.exclusions_en.some((line) => /API/i.test(line)));
});

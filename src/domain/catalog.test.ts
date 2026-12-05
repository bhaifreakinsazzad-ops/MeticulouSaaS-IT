import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_CATALOG } from '../data/catalog.public';
import { validatePublicCatalog } from './catalogValidation';

test('PUBLIC_CATALOG matches exact 7/39/67/54/14/10/9 counts and keeps all source rates inactive with null prices', () => {
  const report = validatePublicCatalog(PUBLIC_CATALOG);
  assert.equal(report.valid, true, `Catalog audit errors: ${report.errors.join('; ')}`);
  assert.equal(report.counts.departments, 7);
  assert.equal(report.counts.services, 39);
  assert.equal(report.counts.core_rate_options, 67);
  assert.equal(report.counts.addons, 54);
  assert.equal(report.counts.solutions, 14);
  assert.equal(report.counts.managed_plan_tiers, 10);
  assert.equal(report.counts.managed_plan_families, 9);
  assert.equal(report.counts.unique_rates, 145);
  assert.equal(report.counts.active_source_rates, 0);
  assert.equal(report.counts.non_null_source_prices, 0);
});


// Independently transcribed from the official Master Catalog V1.1, pp. 5–20.
// IDs only: this must not publish the source rates or authorize availability.
test('public catalog preserves the exact official V1.1 canonical ID set and critical bundle relationships', () => {
  const official = `T01-DISCOVERY T01-MVP T07-SCREEN T07-PROTOTYPE T02-DISCOVERY T02-BUILD T03-PWA T03-MOBILE T04-PORTAL_DISCOVERY T04-BUILD T05-DASH T06-API A04-PILOT A04-LLM A01-BOT_SETUP A01-ASSIST A02-VOICE A03-WORKFLOW A03-WA A05-CRM_SETUP A05-SALES W01-MINI W01-BUSINESS W02-LP W02-FUNNEL W03-LAUNCHSITE W03-STORE W04-BOOK W04-FORM S01-AUDIT S02-RESEARCH S03-STRATEGY S04-SESSION B01-LOGO B01-IDENTITY B01-GUIDE B02-PACK B03-PRINT B04-SOCIAL B04-CAROUSEL B04-STATIC B04-ADSTD B04-ADPRO B05-PRODUCT B05-EDIT B06-REEL B06-LONG B06-COMMERCIAL B07-MOTION D01-STATIC_PILOT D01-SMOOTH_PILOT D01-PRO D02-PITCH D03-PROFILE D04-KB D05-COPY D06-INFO G01-SINGLE G01-TRIPLE G02-BOOST G02-LAUNCH G03-LEADS G04-CRO G05-SEO G06-PIXEL G06-GA4 G06-CAPI K01 K02 K03 K04 K05 K06 K07 K08 K09 K10 K11 K12 K13 K14 P01-PRESENCE P02-GROWTH P03-PRO P04-EXPERT P05-ADS P06-HOST P06-CARE P07-DESK P08-EXPERT P09-CARE`.split(' ').concat(
    Array.from({ length: 54 }, (_, i) => `AD${String(i + 1).padStart(3, '0')}`)
  );
  const actual = [...PUBLIC_CATALOG.core_rate_options, ...PUBLIC_CATALOG.addons, ...PUBLIC_CATALOG.solutions, ...PUBLIC_CATALOG.managed_plan_tiers];
  assert.deepEqual(actual.map(r => r.id).sort(), official.sort());
  assert.deepEqual(PUBLIC_CATALOG.solutions.find(s => s.id === 'K01')?.component_rate_ids, ['W03-LAUNCHSITE']);
  assert.deepEqual(PUBLIC_CATALOG.solutions.find(s => s.id === 'K02')?.component_rate_ids, ['B01-LOGO', 'B01-GUIDE', 'D03-PROFILE', 'D04-KB', 'D05-COPY']);
  assert.deepEqual(actual.filter(r => r.source_release_status === 'PILOT_GATE').map(r => r.id).sort(), ['D01-SMOOTH_PILOT', 'D01-STATIC_PILOT', 'K01', 'W03-LAUNCHSITE']);
});

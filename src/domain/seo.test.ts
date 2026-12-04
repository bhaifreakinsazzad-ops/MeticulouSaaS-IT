import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_CATALOG } from '../data/catalog.public';
import { CANONICAL_ORIGIN, isPrivateNoIndexRoute, resolveRouteSeo } from './seo';

test('resolveRouteSeo emits index,follow and structured schemas for public routes', () => {
  const home = resolveRouteSeo('/', PUBLIC_CATALOG, 'en');
  assert.equal(home.robots, 'index, follow');
  assert.equal(home.canonicalUrl, `${CANONICAL_ORIGIN}/`);
  assert.ok(home.jsonLd.some((item) => item['@type'] === 'Organization'));
  assert.ok(home.jsonLd.some((item) => item['@type'] === 'ProfessionalService'));
  assert.ok(home.jsonLd.some((item) => item['@type'] === 'FAQPage'));

  const w03 = PUBLIC_CATALOG.services.find((s) => s.id === 'W03');
  assert.ok(w03);
  const svcSeo = resolveRouteSeo(`/services/${w03.slug}`, PUBLIC_CATALOG, 'en');
  assert.equal(svcSeo.robots, 'index, follow');
  assert.match(svcSeo.title, /W03/);
  assert.ok(svcSeo.jsonLd.some((item) => item['@type'] === 'Service'));
});

test('resolveRouteSeo enforces noindex,nofollow and suppresses JSON-LD on private routes and strips dynamic order IDs', () => {
  const privateRoutes = [
    '/app',
    '/app/orders',
    '/app/orders/ord-999',
    '/admin',
    '/admin/payments',
    '/checkout',
    '/checkout/ord-1',
    '/cart',
    '/quotes/new',
    '/login',
    '/register',
    '/reset',
    '/auth/callback',
  ];

  for (const route of privateRoutes) {
    assert.equal(isPrivateNoIndexRoute(route), true, `Expected ${route} to be private`);
    const meta = resolveRouteSeo(route, PUBLIC_CATALOG, 'en');
    assert.equal(meta.robots, 'noindex, nofollow');
    assert.deepEqual(meta.jsonLd, []);
  }

  assert.equal(resolveRouteSeo('/app/orders/ord-999', PUBLIC_CATALOG, 'en').canonicalUrl, `${CANONICAL_ORIGIN}/app/orders`);
  assert.equal(resolveRouteSeo('/checkout/ord-1', PUBLIC_CATALOG, 'en').canonicalUrl, `${CANONICAL_ORIGIN}/checkout`);
});

test('resolveRouteSeo returns 404 noindex on unknown/malformed routes without throwing', () => {
  const badSlug = resolveRouteSeo('/services/does-not-exist-service', PUBLIC_CATALOG, 'en');
  assert.equal(badSlug.robots, 'noindex, nofollow');
  assert.match(badSlug.title, /404/);
  assert.deepEqual(badSlug.jsonLd, []);

  const malformed = resolveRouteSeo('/services/%E0%A4%A', PUBLIC_CATALOG, 'en');
  assert.equal(malformed.robots, 'noindex, nofollow');
  assert.match(malformed.title, /404/);

  const unknownTop = resolveRouteSeo('/unknown-page', PUBLIC_CATALOG, 'bn');
  assert.equal(unknownTop.robots, 'noindex, nofollow');
  assert.match(unknownTop.title, /404/);
});

test('public/robots.txt and public/sitemap.xml stay aligned with canonical catalog and private route protections', () => {
  const robotsTxt = fs.readFileSync(path.resolve('public/robots.txt'), 'utf8');
  assert.ok(robotsTxt.includes('Disallow: /app'));
  assert.ok(robotsTxt.includes('Disallow: /admin'));
  assert.ok(robotsTxt.includes('Disallow: /checkout'));
  assert.ok(robotsTxt.includes(`Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`));

  const sitemapXml = fs.readFileSync(path.resolve('public/sitemap.xml'), 'utf8');
  for (const svc of PUBLIC_CATALOG.services) {
    if (svc.publication !== 'ARCHIVED') {
      assert.ok(
        sitemapXml.includes(`${CANONICAL_ORIGIN}/services/${svc.slug}`),
        `Missing sitemap entry for ${svc.slug}`,
      );
    }
  }
});

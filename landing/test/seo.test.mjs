import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageUrl, alternates, jsonLd } from '../lib/seo.mjs';

const site = { baseUrl: 'https://growwatch.dk', appUrl: 'https://www.growwatch.app' };

test('page URLs: Danish at /, English at /en/', () => {
  assert.equal(pageUrl(site, 'da'), 'https://growwatch.dk/');
  assert.equal(pageUrl(site, 'en'), 'https://growwatch.dk/en/');
});

test('alternates list da, en and x-default (Danish)', () => {
  assert.deepEqual(alternates(site, ['da', 'en']), [
    { hreflang: 'da', href: 'https://growwatch.dk/' },
    { hreflang: 'en', href: 'https://growwatch.dk/en/' },
    { hreflang: 'x-default', href: 'https://growwatch.dk/' },
  ]);
});

test('JSON-LD has a free SoftwareApplication, Organization, WebSite and matching FAQPage', () => {
  const faq = [{ q: 'Er det gratis?', a: 'Ja.' }];
  const data = JSON.parse(jsonLd(site, 'da', { name: 'GrowWatch', description: 'D', faq }));
  const types = data['@graph'].map((n) => n['@type']);
  assert.deepEqual(types, ['SoftwareApplication', 'Organization', 'WebSite', 'FAQPage']);
  const app = data['@graph'][0];
  assert.equal(app.offers.price, '0');
  assert.equal(app.offers.priceCurrency, 'DKK');
  assert.equal(app.inLanguage, 'da');
  assert.equal(data['@graph'][3].mainEntity[0].acceptedAnswer.text, 'Ja.');
});

test('FAQ answers lose their HTML tags in JSON-LD', () => {
  const data = JSON.parse(jsonLd(site, 'en', { name: 'x', description: 'd', faq: [{ q: 'Q', a: 'Write to <a href="mailto:x">x</a>.' }] }));
  assert.equal(data['@graph'][3].mainEntity[0].acceptedAnswer.text, 'Write to x.');
});

test('JSON-LD cannot break out of its script tag', () => {
  const out = jsonLd(site, 'en', { name: 'x', description: '</script><b>', faq: [] });
  assert.ok(!out.includes('</script>'));
});

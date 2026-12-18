import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../lib/render.mjs';

test('escapes {{x}} and keeps {{{x}}} raw', () => {
  assert.equal(render('<p>{{a}}</p>{{{b}}}', { a: '<b>&"', b: '<i>x</i>' }), '<p>&lt;b&gt;&amp;&quot;</p><i>x</i>');
});

test('reads dotted paths', () => {
  assert.equal(render('{{hero.h1}}', { hero: { h1: 'Hej' } }), 'Hej');
});

test('throws on a missing key so no text silently disappears', () => {
  assert.throws(() => render('{{nope}}', {}), /Missing key "nope"/);
});

test('{{#flag}} shows a block when truthy, {{^flag}} when falsy', () => {
  const t = '{{#on}}yes{{/on}}{{^on}}no{{/on}}';
  assert.equal(render(t, { on: true }), 'yes');
  assert.equal(render(t, { on: false }), 'no');
});

test('{{#list}} repeats for arrays with the item as context, outer keys still visible', () => {
  const t = '{{#faq}}<dt>{{q}}</dt><dd>{{a}} {{site}}</dd>{{/faq}}';
  assert.equal(render(t, { site: 'GW', faq: [{ q: '1', a: 'x' }, { q: '2', a: 'y' }] }),
    '<dt>1</dt><dd>x GW</dd><dt>2</dt><dd>y GW</dd>');
});

test('nested sections of the same name close correctly', () => {
  const t = '{{#a}}[{{#b}}B{{/b}}]{{/a}}';
  assert.equal(render(t, { a: true, b: true }), '[B]');
});

test('{{.}} is the current array item for lists of strings', () => {
  assert.equal(render('{{#ticks}}<li>{{.}}</li>{{/ticks}}', { ticks: ['a', 'b'] }), '<li>a</li><li>b</li>');
});

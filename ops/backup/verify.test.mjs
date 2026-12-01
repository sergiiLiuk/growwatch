import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { compareCounts, COLLECTIONS } = createRequire(import.meta.url)('./verify.js');
const all = n => Object.fromEntries(COLLECTIONS.map(c => [c, n]));
const find = (rs, c) => rs.find(r => r.collection === c);

test('equal counts pass', () => assert.ok(compareCounts(all(5), all(5)).every(r => r.ok)));
test('live higher passes', () => assert.ok(compareCounts({ ...all(5), users: 6 }, all(5)).every(r => r.ok)));
test('both empty pass', () => assert.ok(compareCounts(all(0), all(0)).every(r => r.ok)));
test('restored higher fails', () => assert.equal(find(compareCounts(all(5), { ...all(5), plants: 6 }), 'plants').ok, false));
test('live 0 restored >0 fails', () => assert.equal(find(compareCounts(all(0), { ...all(0), plants: 1 }), 'plants').ok, false));
test('restored empty fails', () => assert.match(find(compareCounts(all(5), { ...all(5), plantactions: 0 }), 'plantactions').reason, /empty/));
test('missing collections fail', () => {
  assert.match(find(compareCounts({ ...all(1), users: null }, all(1)), 'users').reason, /missing in live/);
  assert.match(find(compareCounts(all(1), { ...all(1), plantreminders: null }), 'plantreminders').reason, /missing in restored/);
});

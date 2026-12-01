// Backup count check. Runs in mongosh:
//   VERIFY_MODE=save-live LIVE_FILE=/tmp/live.json mongosh "$MONGODB_URI" --quiet --file verify.js
//   VERIFY_MODE=compare   LIVE_FILE=/tmp/live.json mongosh "mongodb://127.0.0.1:27018" --quiet --file verify.js
const COLLECTIONS = ['users', 'plants', 'plantactions', 'plantreminders'];

/** live may be higher (writes after the dump); restored never higher, never empty when live has data, none missing. */
function compareCounts(live, restored) {
  return COLLECTIONS.map(collection => {
    const l = live[collection] ?? null;
    const r = restored[collection] ?? null;
    const base = { collection, live: l, restored: r };
    if (l === null) return { ...base, ok: false, reason: 'missing in live database' };
    if (r === null) return { ...base, ok: false, reason: 'missing in restored copy' };
    if (l > 0 && r === 0) return { ...base, ok: false, reason: 'restored copy is empty' };
    if (r > l) return { ...base, ok: false, reason: 'restored copy has more documents than live' };
    return { ...base, ok: true };
  });
}

function countAll(database) {
  const names = new Set(database.getCollectionNames());
  const out = {};
  for (const c of COLLECTIONS) out[c] = names.has(c) ? database.getCollection(c).countDocuments({}) : null;
  return out;
}

if (typeof module !== 'undefined' && module.exports && typeof db === 'undefined') {
  module.exports = { compareCounts, COLLECTIONS };
} else {
  const fs = require('fs');
  const mode = process.env.VERIFY_MODE;
  const file = process.env.LIVE_FILE;
  if (!file) throw new Error('LIVE_FILE is required');
  if (mode === 'save-live') {
    fs.writeFileSync(file, JSON.stringify({ dbName: db.getName(), counts: countAll(db) }));
    print('Saved live counts');
  } else if (mode === 'compare') {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const checks = compareCounts(saved.counts, countAll(db.getSiblingDB(saved.dbName)));
    for (const c of checks) print(`${c.ok ? 'OK  ' : 'FAIL'} ${c.collection}: live ${c.live ?? '-'}, restored ${c.restored ?? '-'}${c.reason ? ' (' + c.reason + ')' : ''}`);
    if (checks.some(c => !c.ok)) quit(1);
  } else {
    throw new Error('VERIFY_MODE must be save-live or compare');
  }
}

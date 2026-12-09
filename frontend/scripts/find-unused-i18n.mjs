// Lists translation keys in en.json that no source file references, and keys
// present in only one of en.json / da.json. Frontend (src) and backend
// (../backend/src) sources are both scanned, so error keys thrown by the backend
// (e.g. 'plant.notFound') count as used. Dynamic keys built from a prefix
// (e.g. t('plantTypes.' + type)) are covered by DYNAMIC_PREFIXES, which lists only
// prefixes really assembled at runtime.
// Usage: node scripts/find-unused-i18n.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const en = JSON.parse(readFileSync(join(root, 'public/i18n/en.json'), 'utf8'));
const da = JSON.parse(readFileSync(join(root, 'public/i18n/da.json'), 'utf8'));
const nb = JSON.parse(readFileSync(join(root, 'public/i18n/nb.json'), 'utf8'));
const sv = JSON.parse(readFileSync(join(root, 'public/i18n/sv.json'), 'utf8'));

const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`]);

const DYNAMIC_PREFIXES = [
  'growth.stage.', 'growth.from.', 'growth.ask.',
  'admin.reminders.status.',
  'cropPlural.', 'plantTypes.', 'plantTypeGroups.', 'plants.sortBy.',
  'forecast.alert.', 'forecast.badge.',
  'calendar.weekday.', 'admin.usage.event.', 'problems.item.', 'problems.symptom.', 'sow.tip.', 'sow.setup.', 'sow.lastFrostSource.', 'sow.step.', 'sow.legend.', 'sow.tab.',
  'plantDetail.action.', 'plantDetail.logged.',
  'harvest.rec.', 'harvest.tasteScale.', 'harvest.fertilityScale.', 'harvestAmount.unit.',
  'addPlanting.reminder.', 'addPlanting.seed', 'plantCare.amount.',
  'pro.feature.', 'pro.featureBody.',
  'jobs.closeUp.', 'jobs.windSecure.', 'jobs.shadeWater.', 'jobs.ventClose.', 'jobs.ventOpen.',
  'feedback.type.', 'feedback.detail.', 'admin.feedback.filter.',
];

const sources = [];
const walk = dir => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts')) sources.push(readFileSync(p, 'utf8'));
  }
};
walk(join(root, 'src'));
walk(join(root, '..', 'backend', 'src'));
const code = sources.join('\n');

const enKeys = flatten(en);
const daKeys = new Set(flatten(da));
const isUsed = k => code.includes(`'${k}'`) || code.includes(`"${k}"`) || code.includes(`\`${k}\``);
const unused = enKeys.filter(k => !isUsed(k)
  && !(k.endsWith('One') && isUsed(k.slice(0, -3)))
  && !DYNAMIC_PREFIXES.some(p => k.startsWith(p)));
const onlyEn = enKeys.filter(k => !daKeys.has(k));
const onlyDa = [...daKeys].filter(k => !enKeys.includes(k));

console.log(`Unused in code (${unused.length}):`); unused.forEach(k => console.log('  ' + k));
console.log(`Only in en (${onlyEn.length}):`); onlyEn.forEach(k => console.log('  ' + k));
console.log(`Only in da (${onlyDa.length}):`); onlyDa.forEach(k => console.log('  ' + k));
const nbKeys = new Set(flatten(nb));
const missingNb = enKeys.filter(k => !nbKeys.has(k));
const onlyNb = [...nbKeys].filter(k => !enKeys.includes(k));
console.log(`Missing in nb (${missingNb.length}):`); missingNb.forEach(k => console.log('  ' + k));
console.log(`Only in nb (${onlyNb.length}):`); onlyNb.forEach(k => console.log('  ' + k));
const svKeys = new Set(flatten(sv));
const missingSv = enKeys.filter(k => !svKeys.has(k));
const onlySv = [...svKeys].filter(k => !enKeys.includes(k));
console.log(`Missing in sv (${missingSv.length}):`); missingSv.forEach(k => console.log('  ' + k));
console.log(`Only in sv (${onlySv.length}):`); onlySv.forEach(k => console.log('  ' + k));

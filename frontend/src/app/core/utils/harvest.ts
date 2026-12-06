import { intlLocale } from './device-locale';
import type { HarvestUnit, PlantAction } from '../services/plant-action.service';
import type { HarvestTotal } from '../services/plant.service';

/** 12 → "12", 1.25 → "1.25" / "1,25" in the user's language. */
export function formatNumber(n: number, lang: string): string {
  return new Intl.NumberFormat(intlLocale(lang), { maximumFractionDigits: 2 }).format(n);
}

/** Translation key and params for one amount: "12 pcs", "1.4 kg". */
export function amountKey(amount: number, unit: HarvestUnit, lang: string): { key: string; params: { n: string } } {
  return { key: unit === 'kg' ? 'harvestAmount.kg' : 'harvestAmount.count', params: { n: formatNumber(amount, lang) } };
}

/** Harvest totals from a care log (count first, then kg). */
export function totalsFromActions(actions: Pick<PlantAction, 'type' | 'amount' | 'unit'>[]): HarvestTotal[] {
  const sums = new Map<HarvestUnit, number>();
  for (const a of actions) {
    if (a.type !== 'harvest' || a.amount == null || a.amount <= 0 || !a.unit) continue;
    sums.set(a.unit, (sums.get(a.unit) ?? 0) + a.amount);
  }
  return (['count', 'kg'] as HarvestUnit[])
    .filter(u => sums.has(u))
    .map(u => ({ unit: u, total: Math.round(sums.get(u)! * 1000) / 1000 }));
}

/** The unit of the newest harvest entry with an amount, else `count`. */
export function lastHarvestUnit(actions: Pick<PlantAction, 'type' | 'amount' | 'unit'>[]): HarvestUnit {
  return actions.find(a => a.type === 'harvest' && a.amount != null && a.unit)?.unit ?? 'count';
}

/** Parses the amount field: '' → null; "1,5" and "1.5" → 1.5; anything invalid → NaN. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

/** True when `n` is a valid amount for `unit` (null means "no amount"). */
export function validAmount(n: number | null, unit: HarvestUnit): boolean {
  if (n === null) return true;
  if (!Number.isFinite(n) || n <= 0 || n > 9999) return false;
  return unit === 'kg' || Number.isInteger(n);
}

/** "42 pcs · 3.4 kg", or '' when nothing was weighed or counted. */
export function formatTotals(totals: HarvestTotal[] | null | undefined, translate: (key: string, params: object) => string, lang: string): string {
  return (totals ?? []).map(x => {
    const { key, params } = amountKey(x.total, x.unit, lang);
    return translate(key, params);
  }).join(' · ');
}

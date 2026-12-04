import type { BriefingContext, DailyForecastSnapshot } from './smartTip';
import { DEFAULT_FROST_THRESHOLD, DEFAULT_HEAT_THRESHOLD, DEFAULT_WIND_THRESHOLD } from '../weatherDefaults';

/**
 * The few facts a brief is built from, in order of urgency. The same rules as
 * the Home warnings: frost reads the next night's minimum, heat and wind the
 * day's maximum. A morning brief is about today; an evening brief about
 * tonight and tomorrow.
 */
export interface BriefingAlerts {
    frost?: number;
    wind?: number;
    heat?: number;
}

export interface Thresholds { frost?: number | null; heat?: number | null; wind?: number | null }

export function briefingAlerts(forecast: DailyForecastSnapshot[], cycle: 'morning' | 'evening', t: Thresholds = {}): BriefingAlerts {
    const frost = t.frost ?? DEFAULT_FROST_THRESHOLD;
    const heat = t.heat ?? DEFAULT_HEAT_THRESHOLD;
    const wind = t.wind ?? DEFAULT_WIND_THRESHOLD;
    // Morning: today is [0], tonight's low is [1].min. Evening: tomorrow is [1], tonight's low is [1].min.
    const day = cycle === 'morning' ? forecast[0] : forecast[1];
    const night = forecast[1];
    const out: BriefingAlerts = {};
    if (night && typeof night.tempMin === 'number' && night.tempMin <= frost) out.frost = Math.round(night.tempMin);
    if (day && typeof day.windMax === 'number' && day.windMax >= wind) out.wind = Math.round(day.windMax);
    if (day && typeof day.tempMax === 'number' && day.tempMax >= heat) out.heat = Math.round(day.tempMax);
    return out;
}

const ACTION_EN: Record<string, string> = { water: 'water', fertilize: 'feed', prune: 'prune', harvest: 'harvest', note: 'check' };
const ACTION_DA: Record<string, string> = { water: 'vand', fertilize: 'gød', prune: 'beskær', harvest: 'høst', note: 'tjek' };

function listTasks(ctx: BriefingContext, max = 2): string {
    const words = ctx.locale === 'da' ? ACTION_DA : ACTION_EN;
    const shown = ctx.dueReminders.slice(0, max).map(r => `${words[r.actionType.toLowerCase()] ?? r.actionType.toLowerCase()} ${r.plantName}`);
    const more = ctx.dueReminders.length - shown.length;
    const sep = ctx.locale === 'da' ? ' og ' : ' and ';
    const tail = more > 0 ? (ctx.locale === 'da' ? ` (+${more} mere)` : ` (+${more} more)`) : '';
    return shown.join(sep) + tail;
}

/**
 * A short brief built only from facts, never mentioning missing data. Used when
 * no LLM is configured, and as the fallback when the LLM call fails.
 * The weather card above already shows the temperature, so this does not repeat it.
 */
export function factBrief(ctx: BriefingContext): string {
    const da = ctx.locale === 'da';
    const morning = ctx.cycle === 'morning';
    const a = ctx.alerts ?? {};
    const parts: string[] = [];

    if (a.frost !== undefined) {
        parts.push(da ? `Frost i nat (ned til ${a.frost}°C): dæk sarte planter til eller luk drivhuset inden mørkets frembrud.`
            : `Frost tonight (down to ${a.frost}°C): cover tender plants or close the greenhouse before dark.`);
    }
    if (a.wind !== undefined) {
        const when = morning ? (da ? 'i dag' : 'today') : (da ? 'i morgen' : 'tomorrow');
        parts.push(da ? `Kraftig vind ${when} (${a.wind} m/s): bind høje planter op og luk lemme og døre.`
            : `Strong wind ${when} (${a.wind} m/s): tie in tall plants and shut vents and doors.`);
    }
    if (a.heat !== undefined) {
        const when = morning ? (da ? 'i dag' : 'today') : (da ? 'i morgen' : 'tomorrow');
        parts.push(da ? `Varmt ${when} (${a.heat}°C): vand tidligt og giv skygge.`
            : `Hot ${when} (${a.heat}°C): water early and give some shade.`);
    }

    const n = ctx.dueReminders.length;
    if (n > 0) {
        const tasks = listTasks(ctx);
        if (morning) parts.push(da ? `I dag: ${tasks}.` : `Today: ${tasks}.`);
        else parts.push(da ? `Til i morgen: ${tasks}.` : `Coming up tomorrow: ${tasks}.`);
    }

    if (parts.length === 0) {
        if (ctx.plants.length === 0) {
            return da ? 'Tilføj din første plante, så får du daglige råd her.' : 'Add your first plant to get daily advice here.';
        }
        return morning
            ? (da ? 'Intet presserende i dag. En god dag til at kigge planterne efter.' : 'Nothing urgent today. A good day for a quick look over your plants.')
            : (da ? 'En rolig nat i vente. Intet at gøre før i morgen.' : 'A quiet night ahead. Nothing to do before tomorrow.');
    }
    return parts.slice(0, 2).join(' ');
}

import { describe, it, expect } from 'vitest';
import { briefingAlerts, factBrief } from '../src/services/briefingFacts';
import type { BriefingContext } from '../src/services/smartTip';

const day = (tempMin: number, tempMax: number, windMax = 5) => ({ date: '2026-12-04', tempMin, tempMax, windMax, conditionLabel: 'Overcast' });

function ctx(over: Partial<BriefingContext> = {}): BriefingContext {
    return {
        cycle: 'morning', locale: 'en',
        weather: { current: null, forecast3d: [] },
        plants: [{ id: 'p1', name: 'Cucumber', type: 'CUCUMBER', ageWeeks: 13, care: null, recentActions: [] }],
        dueReminders: [], alerts: {}, ...over,
    };
}

describe('briefingAlerts', () => {
    it('reads frost from tonight\'s low and heat/wind from today in the morning', () => {
        const a = briefingAlerts([day(3, 33, 15), day(1, 6)], 'morning');
        expect(a).toEqual({ frost: 1, wind: 15, heat: 33 });
    });
    it('reads tomorrow in the evening', () => {
        expect(briefingAlerts([day(3, 33, 15), day(5, 10, 3)], 'evening')).toEqual({});
    });
    it('uses the user thresholds', () => {
        expect(briefingAlerts([day(3, 10), day(4, 10)], 'morning', { frost: 5 })).toEqual({ frost: 4 });
    });
    it('is empty without a forecast', () => {
        expect(briefingAlerts([], 'morning')).toEqual({});
    });
});

describe('factBrief', () => {
    it('never mentions missing weather', () => {
        const text = factBrief(ctx());
        expect(text).not.toMatch(/weather/i);
        expect(text).toBe('Nothing urgent today. A good day for a quick look over your plants.');
    });
    it('leads with frost, then due care', () => {
        const text = factBrief(ctx({
            alerts: { frost: 1 },
            dueReminders: [{ plantId: 'p1', plantName: 'Cucumber', actionType: 'water', overdueDays: 0 }],
        }));
        expect(text).toBe('Frost tonight (down to 1°C): cover tender plants or close the greenhouse before dark. Today: water Cucumber.');
    });
    it('talks about tomorrow in the evening, in Danish', () => {
        const text = factBrief(ctx({ cycle: 'evening', locale: 'da', dueReminders: [
            { plantId: 'p1', plantName: 'Agurk', actionType: 'water', overdueDays: 0 },
            { plantId: 'p2', plantName: 'Tomat', actionType: 'fertilize', overdueDays: 0 },
            { plantId: 'p3', plantName: 'Chili', actionType: 'water', overdueDays: 0 },
        ] }));
        expect(text).toBe('Til i morgen: vand Agurk og gød Tomat (+1 mere).');
    });
});

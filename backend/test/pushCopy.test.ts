import { describe, expect, it } from 'vitest';
import { pushCopy, pushLocale } from '../src/services/pushCopy';

describe('pushCopy', () => {
    it('writes English', () => {
        expect(pushCopy('water', 'Tomatoes', 'en')).toEqual({ title: '💧 Water Tomatoes', body: 'Time to water. Tap to open.' });
        expect(pushCopy('fertilize', 'Tomatoes', 'en')!.title).toBe('🌱 Fertilize Tomatoes');
        expect(pushCopy('note', 'Tomatoes', 'en')).toEqual({ title: '📝 Check on Tomatoes', body: 'Time to check in and add a note. Tap to open.' });
    });
    it('writes Danish', () => {
        expect(pushCopy('water', 'Tomater', 'da')).toEqual({ title: '💧 Vand Tomater', body: 'Tid til at vande. Tryk for at åbne.' });
        expect(pushCopy('fertilize', 'Tomater', 'da')).toEqual({ title: '🌱 Gød Tomater', body: 'Tid til at gøde. Tryk for at åbne.' });
        expect(pushCopy('note', 'Tomater', 'da')).toEqual({ title: '📝 Tjek Tomater', body: 'Tid til at tjekke og skrive en note. Tryk for at åbne.' });
    });
    it('returns null for actions without reminders', () => {
        expect(pushCopy('prune', 'X', 'en')).toBeNull();
    });
    it('falls back to Danish unless the locale is en', () => {
        expect(pushLocale('en')).toBe('en');
        expect(pushLocale('da')).toBe('da');
        expect(pushLocale(null)).toBe('da');
        expect(pushLocale('fr')).toBe('da');
    });
});

import { weatherPushCopy } from '../src/services/pushCopy';
describe('weatherPushCopy', () => {
    it('writes the weather push in both languages', () => {
        expect(weatherPushCopy('frost', 0.6, 'en')).toEqual({ title: '❄️ Frost tonight: down to 1°C', body: 'Cover or bring in cold-sensitive plants. Tap for the forecast.' });
        expect(weatherPushCopy('heat', 31.4, 'en')).toEqual({ title: '🔥 Hot tomorrow: up to 31°C', body: 'Water early and give young plants shade. Tap for the forecast.' });
        expect(weatherPushCopy('frost', -2.4, 'da')).toEqual({ title: '❄️ Frost i nat: ned til -2°C', body: 'Dæk kuldefølsomme planter til, eller tag dem ind. Tryk for prognosen.' });
        expect(weatherPushCopy('heat', 33, 'da')).toEqual({ title: '🔥 Varmt i morgen: op til 33°C', body: 'Vand tidligt, og giv unge planter skygge. Tryk for prognosen.' });
    });
});

describe('Norwegian', () => {
    it('is chosen for nb, no and nn, and reminder pushes put the plant name first', () => {
        expect(pushLocale('nb')).toBe('nb');
        expect(pushLocale('no')).toBe('nb');
        expect(pushLocale('nn')).toBe('nb');
        expect(pushCopy('water', 'Tomater', 'nb')).toEqual({ title: '💧 Vann Tomater', body: 'På tide å vanne. Trykk for å åpne.' });
    });
});

describe('Swedish', () => {
    it('is chosen for sv and has its own reminder text', () => {
        expect(pushLocale('sv')).toBe('sv');
        expect(pushCopy('water', 'Tomater', 'sv')).toEqual({ title: '💧 Vattna Tomater', body: 'Dags att vattna. Tryck för att öppna.' });
    });
});

import { describe, expect, it } from 'vitest';
import { pushCopy, pushLocale } from '../src/services/pushCopy';

describe('pushCopy', () => {
    it('writes English', () => {
        expect(pushCopy('water', 'Tomatoes', 'en')).toEqual({ title: '💧 Time to water: Tomatoes', body: 'Time to water Tomatoes. Tap to open.' });
        expect(pushCopy('fertilize', 'Tomatoes', 'en')!.title).toBe('🌱 Time to fertilize: Tomatoes');
        expect(pushCopy('note', 'Tomatoes', 'en')).toEqual({ title: '📝 Check-in due: Tomatoes', body: 'Check in on Tomatoes and add a note. Tap to open.' });
    });
    it('writes Danish', () => {
        expect(pushCopy('water', 'Tomater', 'da')).toEqual({ title: '💧 Tid til at vande: Tomater', body: 'Tid til at vande Tomater. Tryk for at åbne.' });
        expect(pushCopy('fertilize', 'Tomater', 'da')).toEqual({ title: '🌱 Tid til at gøde: Tomater', body: 'Tid til at gøde Tomater. Tryk for at åbne.' });
        expect(pushCopy('note', 'Tomater', 'da')).toEqual({ title: '📝 Tid til et tjek: Tomater', body: 'Tjek Tomater og skriv en note. Tryk for at åbne.' });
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

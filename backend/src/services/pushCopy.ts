export type PushLocale = 'en' | 'da';

/** Same rule as the emails: English only when the user chose it. */
export function pushLocale(locale: string | null | undefined): PushLocale {
    return locale === 'en' ? 'en' : 'da';
}

const COPY: Record<PushLocale, Record<string, (name: string) => { title: string; body: string }>> = {
    en: {
        water:     n => ({ title: `💧 Time to water: ${n}`,     body: `Time to water ${n}. Tap to open.` }),
        fertilize: n => ({ title: `🌱 Time to fertilize: ${n}`, body: `Time to fertilize ${n}. Tap to open.` }),
        note:      n => ({ title: `📝 Check-in due: ${n}`,      body: `Check in on ${n} and add a note. Tap to open.` }),
    },
    da: {
        water:     n => ({ title: `💧 Tid til at vande: ${n}`, body: `Tid til at vande ${n}. Tryk for at åbne.` }),
        fertilize: n => ({ title: `🌱 Tid til at gøde: ${n}`,  body: `Tid til at gøde ${n}. Tryk for at åbne.` }),
        note:      n => ({ title: `📝 Tid til et tjek: ${n}`,  body: `Tjek ${n} og skriv en note. Tryk for at åbne.` }),
    },
};

/** Title and body of a reminder push, or null for an action type without reminders. */
export function pushCopy(actionType: string, plantName: string, locale: PushLocale): { title: string; body: string } | null {
    return COPY[locale][actionType]?.(plantName) ?? null;
}

/** Evening-before frost/heat warning. `value` is tomorrow's minimum (frost) or maximum (heat) in °C. */
export function weatherPushCopy(kind: 'frost' | 'heat', value: number, locale: PushLocale): { title: string; body: string } {
    const n = Math.round(value);
    const copy = {
        en: {
            frost: { title: `❄️ Frost tonight: down to ${n}°C`, body: 'Cover or bring in cold-sensitive plants. Tap for the forecast.' },
            heat: { title: `🔥 Hot tomorrow: up to ${n}°C`, body: 'Water early and give young plants shade. Tap for the forecast.' },
        },
        da: {
            frost: { title: `❄️ Frost i nat: ned til ${n}°C`, body: 'Dæk kuldefølsomme planter til, eller tag dem ind. Tryk for prognosen.' },
            heat: { title: `🔥 Varmt i morgen: op til ${n}°C`, body: 'Vand tidligt, og giv unge planter skygge. Tryk for prognosen.' },
        },
    } as const;
    return copy[locale][kind];
}

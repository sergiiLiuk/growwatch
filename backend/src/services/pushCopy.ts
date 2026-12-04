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

/**
 * Evening-before greenhouse job push (tomorrow's top job when there is no
 * frost or heat warning). `value` is °C, or m/s for windSecure.
 */
export function jobPushCopy(job: string, value: number, locale: PushLocale): { title: string; body: string } {
    const n = Math.round(value);
    const copy: Record<PushLocale, Record<string, { title: string; body: string }>> = {
        en: {
            closeUp: { title: `❄️ Frost tomorrow night: down to ${n}°C`, body: 'Close the greenhouse in the evening and cover tender plants. Tap for today\'s jobs.' },
            windSecure: { title: `💨 Windy tomorrow: up to ${n} m/s`, body: 'Keep the door and vents closed, and check that panes and covers are secure.' },
            shadeWater: { title: `🔥 Hot tomorrow: up to ${n}°C`, body: 'Water early and shade the greenhouse.' },
            ventClose: { title: `🌙 Cold night after a warm day: down to ${n}°C`, body: 'Open up in the day, and close the vents and door before evening.' },
            ventOpen: { title: `🌤️ Sunny tomorrow: up to ${n}°C`, body: 'Open the vents or the door in the morning so the greenhouse does not overheat.' },
        },
        da: {
            closeUp: { title: `❄️ Frost i morgen nat: ned til ${n}°C`, body: 'Luk drivhuset om aftenen, og dæk sarte planter til. Tryk for dagens opgaver.' },
            windSecure: { title: `💨 Blæsende i morgen: op til ${n} m/s`, body: 'Hold dør og luger lukket, og tjek at ruder og afdækning sidder fast.' },
            shadeWater: { title: `🔥 Varmt i morgen: op til ${n}°C`, body: 'Vand tidligt, og skyg for drivhuset.' },
            ventClose: { title: `🌙 Kold nat efter en varm dag: ned til ${n}°C`, body: 'Luft ud i løbet af dagen, og luk luger og dør inden aften.' },
            ventOpen: { title: `🌤️ Sol i morgen: op til ${n}°C`, body: 'Åbn luger eller døren om morgenen, så drivhuset ikke bliver for varmt.' },
        },
    };
    return copy[locale][job] ?? copy[locale].ventOpen;
}

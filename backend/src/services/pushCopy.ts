import { AppLocale, appLocale } from '../locale';

export type PushLocale = AppLocale;

/** Same rule as the emails (see appLocale). */
export const pushLocale = appLocale;

const COPY: Record<PushLocale, Record<string, (name: string) => { title: string; body: string }>> = {
    en: {
        water:     n => ({ title: `💧 Water ${n}`,     body: 'Time to water. Tap to open.' }),
        fertilize: n => ({ title: `🌱 Fertilize ${n}`, body: 'Time to fertilize. Tap to open.' }),
        note:      n => ({ title: `📝 Check on ${n}`,      body: 'Time to check in and add a note. Tap to open.' }),
    },
    da: {
        water:     n => ({ title: `💧 Vand ${n}`, body: 'Tid til at vande. Tryk for at åbne.' }),
        fertilize: n => ({ title: `🌱 Gød ${n}`,  body: 'Tid til at gøde. Tryk for at åbne.' }),
        note:      n => ({ title: `📝 Tjek ${n}`,  body: 'Tid til at tjekke og skrive en note. Tryk for at åbne.' }),
    },
    nb: {
        water:     n => ({ title: `💧 Vann ${n}`,     body: 'På tide å vanne. Trykk for å åpne.' }),
        fertilize: n => ({ title: `🌱 Gjødsle ${n}`,  body: 'På tide å gjødsle. Trykk for å åpne.' }),
        note:      n => ({ title: `📝 Sjekk ${n}`,    body: 'På tide å sjekke og skrive et notat. Trykk for å åpne.' }),
    },
    sv: {
        water:     n => ({ title: `💧 Vattna ${n}`,   body: 'Dags att vattna. Tryck för att öppna.' }),
        fertilize: n => ({ title: `🌱 Gödsla ${n}`,   body: 'Dags att gödsla. Tryck för att öppna.' }),
        note:      n => ({ title: `📝 Titta till ${n}`, body: 'Dags att titta till och skriva en anteckning. Tryck för att öppna.' }),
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
        nb: {
            frost: { title: `❄️ Frost i natt: ned til ${n}°C`, body: 'Dekk til eller ta inn kuldefølsomme planter. Trykk for værmeldingen.' },
            heat: { title: `🔥 Varmt i morgen: opptil ${n}°C`, body: 'Vann tidlig, og gi unge planter skygge. Trykk for værmeldingen.' },
        },
        sv: {
            frost: { title: `❄️ Frost i natt: ner till ${n}°C`, body: 'Täck över eller ta in köldkänsliga växter. Tryck för prognosen.' },
            heat: { title: `🔥 Varmt i morgon: upp till ${n}°C`, body: 'Vattna tidigt och ge unga plantor skugga. Tryck för prognosen.' },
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
        nb: {
            closeUp: { title: `❄️ Frost i morgen natt: ned til ${n}°C`, body: 'Lukk drivhuset om kvelden, og dekk til ømfintlige planter. Trykk for dagens oppgaver.' },
            windSecure: { title: `💨 Blåsete i morgen: opptil ${n} m/s`, body: 'Hold døren og ventilene lukket, og sjekk at ruter og tildekking sitter godt.' },
            shadeWater: { title: `🔥 Varmt i morgen: opptil ${n}°C`, body: 'Vann tidlig, og skygg for drivhuset.' },
            ventClose: { title: `🌙 Kald natt etter en varm dag: ned til ${n}°C`, body: 'Luft ut i løpet av dagen, og lukk ventiler og dør før kvelden.' },
            ventOpen: { title: `🌤️ Sol i morgen: opptil ${n}°C`, body: 'Åpne ventilene eller døren om morgenen, så drivhuset ikke blir for varmt.' },
        },
        sv: {
            closeUp: { title: `❄️ Frost i morgon natt: ner till ${n}°C`, body: 'Stäng växthuset på kvällen och täck över ömtåliga växter. Tryck för dagens sysslor.' },
            windSecure: { title: `💨 Blåsigt i morgon: upp till ${n} m/s`, body: 'Håll dörr och luckor stängda och kontrollera att rutor och täckning sitter fast.' },
            shadeWater: { title: `🔥 Varmt i morgon: upp till ${n}°C`, body: 'Vattna tidigt och skugga växthuset.' },
            ventClose: { title: `🌙 Kall natt efter en varm dag: ner till ${n}°C`, body: 'Vädra under dagen och stäng luckor och dörr före kvällen.' },
            ventOpen: { title: `🌤️ Sol i morgon: upp till ${n}°C`, body: 'Öppna luckorna eller dörren på morgonen så att växthuset inte blir för varmt.' },
        },
    };
    return copy[locale][job] ?? copy[locale].ventOpen;
}

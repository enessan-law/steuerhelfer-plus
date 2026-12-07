/**
 * Zeitlogik in Europe/Berlin.
 * Ereignisse werden als ISO-Zeitpunkte MIT Offset gespeichert (z. B. 2026-09-23T07:15:00+02:00).
 * Dauern = tatsächlich verstrichene Zeit (korrekt über die Zeitumstellung 29.03./25.10.2026).
 */
export type IsoInstant = string;
export type IsoDate = string; // YYYY-MM-DD (Kalendertag in Europe/Berlin)

const TZ = 'Europe/Berlin';
const MIN = 60_000;

export const toMs = (i: IsoInstant): number => {
  const ms = Date.parse(i);
  if (Number.isNaN(ms)) throw new Error(`Ungültiger Zeitpunkt: ${i}`);
  return ms;
};

const dtf = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});

const parts = (ms: number) =>
  Object.fromEntries(dtf.formatToParts(new Date(ms)).map(x => [x.type, x.value])) as Record<string, string>;

/** Kalendertag (Berlin) eines Zeitpunkts in ms. */
export const berlinDateOf = (ms: number): IsoDate => {
  const p = parts(ms);
  return `${p.year}-${p.month}-${p.day}`;
};

/** Offset Berlins gegenüber UTC in Minuten zu einem Zeitpunkt. */
const offsetMin = (ms: number): number => {
  const p = parts(ms);
  const hour = p.hour === '24' ? 0 : Number(p.hour);
  const asUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, hour, +p.minute!, +p.second!);
  return Math.round((asUtc - ms) / MIN);
};

/** Zeitpunkt 00:00 Uhr Berliner Zeit des Kalendertags (in ms). */
export const berlinMidnight = (d: IsoDate): number => {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, day, 0, 0, 0);
  let ms = guess - offsetMin(guess) * MIN;
  ms = guess - offsetMin(ms) * MIN;
  return ms;
};

export const addDays = (d: IsoDate, n: number): IsoDate => {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
};

export const addMonths = (d: IsoDate, n: number): IsoDate => {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1 + n, day)).toISOString().slice(0, 10);
};

export const daysBetween = (a: IsoDate, b: IsoDate): number =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);

/** ISO-Woche als Schlüssel "YYYY-Www" (Montag = Wochenbeginn). */
export const isoWeekKey = (d: IsoDate): string => {
  const t = new Date(d + 'T00:00:00Z');
  const dow = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dow + 3); // Donnerstag derselben Woche
  const year = t.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Thu = new Date(jan4);
  jan4Thu.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + 3);
  const week = 1 + Math.round((t.getTime() - jan4Thu.getTime()) / (7 * 86_400_000));
  return `${year}-W${String(week).padStart(2, '0')}`;
};

/** Montag der ISO-Woche eines Datums. */
export const mondayOf = (d: IsoDate): IsoDate => {
  const t = new Date(d + 'T00:00:00Z');
  return addDays(d, -((t.getUTCDay() + 6) % 7));
};

export const monthOf = (d: IsoDate): string => d.slice(0, 7);
export const HOUR_MS = 3_600_000;

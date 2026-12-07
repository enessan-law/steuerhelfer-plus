/**
 * UI-Hilfen für Zeitangaben in Europe/Berlin.
 * Wandelt „Datum + HH:MM (Ortszeit)“ in einen ISO-Zeitpunkt mit korrektem Offset um
 * (auch an den Tagen der Zeitumstellung) und zurück.
 */
import type { IsoDate } from '../domain/time';

const TZ = 'Europe/Berlin';
const MIN = 60_000;

const dtf = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hour12: false,
});

function parts(ms: number) {
  const p = Object.fromEntries(dtf.formatToParts(new Date(ms)).map(x => [x.type, x.value])) as Record<string, string>;
  return { y: +p.year!, mo: +p.month!, d: +p.day!, h: p.hour === '24' ? 0 : +p.hour!, mi: +p.minute! };
}

function offsetMin(ms: number): number {
  const p = parts(ms);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ms / MIN) * MIN) / MIN);
}

/** Ortszeit (Berlin) → ms. Bei doppelt vorkommender Uhrzeit (Ende Sommerzeit) wird die erste gewählt. */
export function berlinLocalToMs(date: IsoDate, hhmm: string): number {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = hhmm.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let ms = guess - offsetMin(guess - 120 * MIN) * MIN;
  ms = guess - offsetMin(ms) * MIN;
  return ms;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO-Zeitpunkt mit Berliner Offset, z. B. 2026-09-23T07:15:00+02:00 */
export function toBerlinIso(date: IsoDate, hhmm: string): string {
  const ms = berlinLocalToMs(date, hhmm);
  const p = parts(ms);
  const off = offsetMin(ms);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** Ortszeit HH:MM eines ISO-Zeitpunkts. */
export function hhmmOf(iso: string): string {
  const p = parts(Date.parse(iso));
  return `${pad(p.h)}:${pad(p.mi)}`;
}

/** Berliner Kalendertag eines ISO-Zeitpunkts. */
export function dateOf(iso: string): IsoDate {
  const p = parts(Date.parse(iso));
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function longDate(d: IsoDate): string {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const wd = new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('de-DE', { weekday: 'long', timeZone: 'UTC' });
  return `${wd}, ${day}. ${MONTHS[m - 1]} ${y}`;
}

export const todayBerlin = (): IsoDate => dateOf(new Date().toISOString());

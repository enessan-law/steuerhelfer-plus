import { describe, expect, it } from 'vitest';
import { berlinLocalToMs, dateOf, hhmmOf, toBerlinIso } from '../src/app/timeutil';
import { parseEuro, parseKm } from '../src/app/format';
import { makeBackup, parseBackup } from '../src/app/backup';
import { baseData } from './fixture';

describe('Zeitumwandlung Europe/Berlin', () => {
  it('Sommerzeit: 23.09.2026 07:15 → +02:00', () => {
    expect(toBerlinIso('2026-09-23', '07:15')).toBe('2026-09-23T07:15:00+02:00');
  });
  it('Winterzeit: 15.01.2026 07:15 → +01:00', () => {
    expect(toBerlinIso('2026-01-15', '07:15')).toBe('2026-01-15T07:15:00+01:00');
  });
  it('Tag der Umstellung 29.03.2026: 01:30 → +01:00, 03:30 → +02:00', () => {
    expect(toBerlinIso('2026-03-29', '01:30')).toBe('2026-03-29T01:30:00+01:00');
    expect(toBerlinIso('2026-03-29', '03:30')).toBe('2026-03-29T03:30:00+02:00');
  });
  it('Tag der Rückstellung 25.10.2026: 08:30 → +01:00; 01:00 → +02:00', () => {
    expect(toBerlinIso('2026-10-25', '08:30')).toBe('2026-10-25T08:30:00+01:00');
    expect(toBerlinIso('2026-10-25', '01:00')).toBe('2026-10-25T01:00:00+02:00');
  });
  it('Mitternacht und 23:59', () => {
    expect(toBerlinIso('2026-06-01', '00:00')).toBe('2026-06-01T00:00:00+02:00');
    expect(toBerlinIso('2026-12-31', '23:59')).toBe('2026-12-31T23:59:00+01:00');
  });
  it('Rückrichtung: Uhrzeit und Kalendertag', () => {
    const iso = toBerlinIso('2026-09-23', '19:40');
    expect(hhmmOf(iso)).toBe('19:40');
    expect(dateOf(iso)).toBe('2026-09-23');
    expect(dateOf('2026-09-23T23:30:00Z')).toBe('2026-09-24');
  });
  it('ms-Werte ergeben korrekte Dauer über die Umstellung', () => {
    const a = berlinLocalToMs('2026-10-25', '01:00');
    const b = berlinLocalToMs('2026-10-25', '08:30');
    expect((b - a) / 60_000).toBe(8.5 * 60);
  });
});

describe('Eingabeformate', () => {
  it('Euro', () => {
    expect(parseEuro('8')).toBe(800);
    expect(parseEuro('8,5')).toBe(850);
    expect(parseEuro('4,10 €')).toBe(410);
    expect(parseEuro('1.234,56')).toBe(123456);
    expect(parseEuro('')).toBeUndefined();
    expect(parseEuro('abc')).toBeNaN();
    expect(parseEuro('1,234')).toBeNaN();
  });
  it('Kilometer', () => {
    expect(parseKm('14,6')).toBe(14.6);
    expect(parseKm('')).toBeUndefined();
    expect(parseKm('-3')).toBeNaN();
  });
});

describe('Datensicherung', () => {
  it('Export → Import ergibt denselben Datenbestand', () => {
    const d = baseData();
    expect(parseBackup(JSON.stringify(makeBackup(d)))).toEqual(d);
  });
  it('lehnt fremde oder unvollständige Dateien ab', () => {
    expect(() => parseBackup('kein json')).toThrow(/kein gültiges JSON/);
    expect(() => parseBackup('{"a":1}')).toThrow(/keine Sicherung/);
    const b = makeBackup(baseData()) as unknown as { data: Record<string, unknown> };
    delete b.data.events;
    expect(() => parseBackup(JSON.stringify(b))).toThrow(/events fehlt/);
  });
});

import { emptyYear, hasContent } from '../src/app/db';

describe('Gastmodus: Erkennung echter Eingaben', () => {
  it('unberührter Startbestand zählt nicht', () => {
    expect(hasContent(emptyYear())).toBe(false);
    expect(hasContent(undefined)).toBe(false);
  });
  it('ein angelegter Ort oder ein Ereignis zählt', () => {
    const a = emptyYear(); a.locations.push({ id: 'x', label: 'LG', kind: 'COURT', country: 'DE' });
    expect(hasContent(a)).toBe(true);
    const b = emptyYear(); b.events.push({ id: 'e', type: 'WORK_AT_HOME', date: '2026-12-07' });
    expect(hasContent(b)).toBe(true);
  });
});

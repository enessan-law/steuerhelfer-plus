import { describe, expect, it } from 'vitest';
import { calculateMealAllowances } from '../src/engine/mealAllowance';
import { detectThreeMonthCandidates } from '../src/engine/threeMonth';
import { baseData, dayTrip, id } from './fixture';
import type { TimelineEvent } from '../src/domain/types';

const amountOn = (events: TimelineEvent[], date: string, extra = {}) => {
  const r = calculateMealAllowances(baseData({ events, ...extra }));
  return r.items.find(i => i.date === date);
};

describe('Eintägige Auswärtstätigkeit (§ 9 Abs. 4a S. 3 Nr. 3 EStG)', () => {
  it('genau 8:00 Stunden → 0 € (erforderlich: MEHR als 8 Stunden)', () => {
    expect(amountOn(dayTrip('2026-09-23', '08:00', '16:00'), '2026-09-23')?.deductibleCents).toBe(0);
  });
  it('8:01 Stunden → 14 €', () => {
    expect(amountOn(dayTrip('2026-09-23', '08:00', '16:01'), '2026-09-23')?.deductibleCents).toBe(1400);
  });
  it('Beispiel aus der Spezifikation: 07:15–19:40 → 14 €', () => {
    const r = amountOn(dayTrip('2026-09-23', '07:15', '19:40'), '2026-09-23');
    expect(r?.deductibleCents).toBe(1400);
    expect(r?.trace.join(' ')).toContain('12:25 h');
  });
  it('zwei Abwesenheiten am selben Tag werden zusammengerechnet (BMF Rz. 47): 5 h + 4 h → 14 €', () => {
    const ev = [...dayTrip('2026-09-23', '07:00', '12:00'), ...dayTrip('2026-09-23', '14:00', '18:00')];
    expect(amountOn(ev, '2026-09-23')?.deductibleCents).toBe(1400);
  });
});

describe('Zeitumstellung', () => {
  it('25.10.2026 (Ende Sommerzeit): 01:00+02:00 bis 08:30+01:00 = 8:30 echte Stunden → 14 €', () => {
    const ev: TimelineEvent[] = [
      { id: id(), type: 'LEAVE_HOME', at: '2026-10-25T01:00:00+02:00' },
      { id: id(), type: 'ARRIVE_HOME', at: '2026-10-25T08:30:00+01:00' },
    ];
    expect(amountOn(ev, '2026-10-25')?.deductibleCents).toBe(1400);
  });
  it('29.03.2026 (Beginn Sommerzeit): 01:00+01:00 bis 09:30+02:00 = 7:30 echte Stunden → 0 €', () => {
    const ev: TimelineEvent[] = [
      { id: id(), type: 'LEAVE_HOME', at: '2026-03-29T01:00:00+01:00' },
      { id: id(), type: 'ARRIVE_HOME', at: '2026-03-29T09:30:00+02:00' },
    ];
    expect(amountOn(ev, '2026-03-29')?.deductibleCents).toBe(0);
  });
});

describe('Nachtregel (über Mitternacht ohne Übernachtung)', () => {
  it('20:00–07:00: 4 h / 7 h → 14 € für den zweiten Tag', () => {
    const ev: TimelineEvent[] = [
      { id: id(), type: 'LEAVE_HOME', at: '2026-09-23T20:00:00+02:00' },
      { id: id(), type: 'ARRIVE_HOME', at: '2026-09-24T07:00:00+02:00' },
    ];
    const r = calculateMealAllowances(baseData({ events: ev }));
    expect(r.items.find(i => i.date === '2026-09-24')?.deductibleCents).toBe(1400);
    expect(r.items.find(i => i.date === '2026-09-23')).toBeUndefined();
  });
  it('exakt gleiche Anteile → OPEN_LEGAL_QUESTION statt stiller Zuordnung', () => {
    const ev: TimelineEvent[] = [
      { id: id(), type: 'LEAVE_HOME', at: '2026-09-23T19:00:00+02:00' },
      { id: id(), type: 'ARRIVE_HOME', at: '2026-09-24T05:00:00+02:00' },
    ];
    const r = calculateMealAllowances(baseData({ events: ev }));
    expect(r.items[0]?.status).toBe('OPEN_LEGAL_QUESTION');
    expect(r.warnings.some(w => w.code === 'MIDNIGHT_EQUAL_SPLIT')).toBe(true);
  });
});

describe('Mehrtägige Auswärtstätigkeit mit Übernachtung', () => {
  const trip: TimelineEvent[] = [
    { id: id(), type: 'LEAVE_HOME', at: '2026-09-21T18:00:00+02:00' },
    { id: id(), type: 'OVERNIGHT', night: '2026-09-21', locationId: 'hotel', accommodation: 'HOTEL', costCents: 9000, breakfast: 'NOT_INCLUDED', receipt: true },
    { id: id(), type: 'OVERNIGHT', night: '2026-09-22', locationId: 'hotel', accommodation: 'HOTEL', costCents: 9000, breakfast: 'NOT_INCLUDED', receipt: true },
    { id: id(), type: 'ARRIVE_HOME', at: '2026-09-23T10:00:00+02:00' },
  ];
  it('Anreisetag 14 € ohne Mindestdauer, Zwischentag 28 €, Abreisetag 14 €', () => {
    const r = calculateMealAllowances(baseData({ events: trip }));
    const by = Object.fromEntries(r.items.map(i => [i.date, i.deductibleCents]));
    expect(by).toEqual({ '2026-09-21': 1400, '2026-09-22': 2800, '2026-09-23': 1400 });
  });
  it('gestelltes Frühstück am Zwischentag: 28 € − 5,60 € = 22,40 €', () => {
    const ev = [...trip, { id: id(), type: 'PROVIDED_MEAL', date: '2026-09-22', meal: 'BREAKFAST', providedBy: 'EMPLOYER_OR_ON_BEHALF' } as TimelineEvent];
    expect(amountOn(ev, '2026-09-22')?.deductibleCents).toBe(2240);
  });
  it('gestelltes Mittag- und Abendessen am Abreisetag: 14 € − 22,40 € → 0 € (nicht negativ)', () => {
    const ev = [...trip,
      { id: id(), type: 'PROVIDED_MEAL', date: '2026-09-23', meal: 'LUNCH', providedBy: 'EMPLOYER_OR_ON_BEHALF' } as TimelineEvent,
      { id: id(), type: 'PROVIDED_MEAL', date: '2026-09-23', meal: 'DINNER', providedBy: 'EMPLOYER_OR_ON_BEHALF' } as TimelineEvent];
    expect(amountOn(ev, '2026-09-23')?.deductibleCents).toBe(0);
  });
  it('Zuzahlung mindert die Kürzung: Mittagessen 11,20 € − 5 € Zuzahlung = 6,20 € Kürzung', () => {
    const ev = [...trip, { id: id(), type: 'PROVIDED_MEAL', date: '2026-09-22', meal: 'LUNCH', providedBy: 'EMPLOYER_OR_ON_BEHALF', copaymentCents: 500 } as TimelineEvent];
    expect(amountOn(ev, '2026-09-22')?.deductibleCents).toBe(2800 - 620);
  });
  it('Mahlzeit von Dritten ohne Veranlassung des Dienstherrn → keine Kürzung', () => {
    const ev = [...trip, { id: id(), type: 'PROVIDED_MEAL', date: '2026-09-22', meal: 'DINNER', providedBy: 'OTHER_THIRD_PARTY' } as TimelineEvent];
    expect(amountOn(ev, '2026-09-22')?.deductibleCents).toBe(2800);
  });
});

describe('Ausland', () => {
  it('ohne importierte Tabelle keine Berechnung, sondern offene Frage', () => {
    const r = calculateMealAllowances(baseData({ events: dayTrip('2026-09-23', '06:00', '20:00', '+02:00', 'wien') }));
    expect(r.items[0]?.status).toBe('OPEN_LEGAL_QUESTION');
    expect(r.items[0]?.deductibleCents).toBe(0);
  });
});

describe('Erstattung', () => {
  it('steuerfreie Tagegeld-Erstattung mindert die Pauschale', () => {
    const r = calculateMealAllowances(baseData({
      events: dayTrip('2026-09-23', '07:00', '17:00'),
      reimbursements: [{ id: 'r1', payer: 'DIENSTHERR', type: 'TRAVEL_BAYRKG', date: '2026-10-01', amountCents: 600, taxFree: 'YES', target: { kind: 'MEAL_ALLOWANCE', date: '2026-09-23' } }],
    }));
    expect(r.items[0]?.deductibleCents).toBe(800);
  });
  it('unbekannter Steuerstatus → NEEDS_INPUT', () => {
    const r = calculateMealAllowances(baseData({
      events: dayTrip('2026-09-23', '07:00', '17:00'),
      reimbursements: [{ id: 'r1', payer: 'DIENSTHERR', type: 'TRAVEL_BAYRKG', date: '2026-10-01', amountCents: 600, taxFree: 'UNKNOWN', target: { kind: 'MEAL_ALLOWANCE', date: '2026-09-23' } }],
    }));
    expect(r.items[0]?.status).toBe('NEEDS_INPUT');
  });
});

describe('Dreimonatsfrist', () => {
  // Werktags LG vom 05.01. bis 30.04.2026 (Winterzeit bis 28.03.)
  const workdays: string[] = [];
  for (let d = new Date('2026-01-05T00:00:00Z'); d <= new Date('2026-04-30T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
    const dow = d.getUTCDay();
    if (dow >= 1 && dow <= 5) workdays.push(d.toISOString().slice(0, 10));
  }
  const events = workdays.flatMap(d => dayTrip(d, '07:30', '17:30', d >= '2026-03-29' ? '+02:00' : '+01:00'));

  it('erkennt Kandidat bei ≥ 3 Tagen/Woche über mehr als 3 Monate', () => {
    const { candidates, warnings } = detectThreeMonthCandidates(baseData({ events }));
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ locationId: 'lg', runStart: '2026-01-05', potentialExpiry: '2026-04-05' });
    expect(warnings[0]?.code).toBe('THREE_MONTH_CANDIDATE');
  });
  it('ohne Bestätigung wird NICHT gekürzt', () => {
    expect(amountOn(events, '2026-04-20')?.deductibleCents).toBe(1400);
  });
  it('nach bestätigtem Fristablauf wird die Zeit am Ort abgezogen → 0 €', () => {
    const r = calculateMealAllowances(baseData({
      events,
      assumptions: { ...baseData().assumptions, threeMonthExpiries: [{ locationId: 'lg', expiredFrom: '2026-04-05', confirmedByUser: true }] },
    }));
    expect(r.items.find(i => i.date === '2026-04-20')?.deductibleCents).toBe(0);
    expect(r.items.find(i => i.date === '2026-04-02')?.deductibleCents).toBe(1400);
  });
  it('nur 2 Tage/Woche → Frist beginnt nicht', () => {
    const twoDays = workdays.filter(d => [1, 3].includes(new Date(d + 'T00:00:00Z').getUTCDay()));
    const ev = twoDays.flatMap(d => dayTrip(d, '07:30', '17:30', d >= '2026-03-29' ? '+02:00' : '+01:00'));
    expect(detectThreeMonthCandidates(baseData({ events: ev })).candidates).toHaveLength(0);
  });
  it('Unterbrechung ≥ 4 Wochen → Neubeginn', () => {
    const withGap = workdays.filter(d => d < '2026-02-15' || d >= '2026-03-16');
    const ev = withGap.flatMap(d => dayTrip(d, '07:30', '17:30', d >= '2026-03-29' ? '+02:00' : '+01:00'));
    const { candidates } = detectThreeMonthCandidates(baseData({ events: ev }));
    expect(candidates).toHaveLength(0); // zweiter Lauf 16.03.–30.04. < 3 Monate
  });
});

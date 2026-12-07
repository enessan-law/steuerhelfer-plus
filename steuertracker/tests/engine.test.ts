import { describe, expect, it } from 'vitest';
import { calculateTravelExpenses } from '../src/engine/travel';
import { calculateAccommodation } from '../src/engine/accommodation';
import { calculateEquipment, linearSchedule } from '../src/engine/equipment';
import { calculateHomeOfficeDays, calculateHomeOfficeRoom } from '../src/engine/homeOffice';
import { calculateTelecom, calculateGeneralExpenses } from '../src/engine/expenses';
import { calculateAnnualExpenses } from '../src/engine';
import { baseData, dayTrip, id } from './fixture';
import type { Asset, TimelineEvent, TripEvent } from '../src/domain/types';

const trip = (over: Partial<TripEvent>): TripEvent => ({
  id: id('t'), type: 'TRIP', start: '2026-09-23T07:15:00+02:00', fromLocationId: 'home', toLocationId: 'lg',
  mode: 'CAR', vehicleId: 'car', businessTripStatus: 'NOT_REQUIRED', ...over,
});

describe('Fahrtkosten (§ 9 Abs. 1 S. 3 Nr. 4a EStG)', () => {
  it('Pkw: 14,6 km × 0,30 € = 4,38 €', () => {
    const r = calculateTravelExpenses(baseData({ events: [trip({})] }));
    expect(r.items[0]?.deductibleCents).toBe(438);
  });
  it('Motorrad: 14,6 km × 0,20 € = 2,92 €', () => {
    const r = calculateTravelExpenses(baseData({ events: [trip({ mode: 'MOTORBIKE', vehicleId: 'moto' })] }));
    expect(r.items[0]?.deductibleCents).toBe(292);
  });
  it('manuelle Entfernung hat Vorrang und wird gekennzeichnet', () => {
    const d = baseData({ events: [trip({})] });
    d.routes[0]!.manualKm = 20;
    const r = calculateTravelExpenses(d);
    expect(r.items[0]?.deductibleCents).toBe(600);
    expect(r.items[0]?.trace).toContain('Manuell angepasste Entfernung');
  });
  it('unbekannte Strecke → NEEDS_INPUT statt geschätzter Wert', () => {
    const r = calculateTravelExpenses(baseData({ events: [trip({ toLocationId: 'hotel' })] }));
    expect(r.items[0]?.status).toBe('NEEDS_INPUT');
    expect(r.items[0]?.deductibleCents).toBe(0);
  });
  it('ÖPNV-Einzelticket: tatsächliche Kosten', () => {
    const r = calculateTravelExpenses(baseData({ events: [trip({ mode: 'PUBLIC_TRANSPORT', costCents: 400 })] }));
    expect(r.items[0]?.deductibleCents).toBe(400);
  });
  it('Fahrrad: kein Kilometersatz', () => {
    const r = calculateTravelExpenses(baseData({ events: [trip({ mode: 'BICYCLE' })] }));
    expect(r.items[0]?.deductibleCents).toBe(0);
  });
  it('Dienstreise-Status unbekannt → Dokumentationshinweis', () => {
    const r = calculateTravelExpenses(baseData({ events: [trip({ businessTripStatus: 'UNKNOWN' })] }));
    expect(r.warnings.some(w => w.code === 'BUSINESS_TRIP_DOCS')).toBe(true);
  });
});

describe('Deutschlandticket – Amortisationsvergleich', () => {
  const dt = (n: number) => Array.from({ length: n }, (_, i) =>
    trip({ mode: 'DEUTSCHLANDTICKET', vehicleId: undefined, start: `2026-10-${String(i + 1).padStart(2, '0')}T07:00:00+02:00` }));
  it('amortisiert (18 × 4 € = 72 € ≥ 63 €) → 63 €', () => {
    const r = calculateTravelExpenses(baseData({ events: dt(18), deutschlandticket: [{ month: '2026-10', priceCents: 6300 }] }));
    expect(r.items.find(i => i.id === 'dticket:2026-10')?.deductibleCents).toBe(6300);
  });
  it('nicht amortisiert (4 × 4 € = 16 €) → 16 €', () => {
    const r = calculateTravelExpenses(baseData({ events: dt(4), deutschlandticket: [{ month: '2026-10', priceCents: 6300 }] }));
    expect(r.items.find(i => i.id === 'dticket:2026-10')?.deductibleCents).toBe(1600);
  });
  it('fehlender Einzelfahrpreis → NEEDS_INPUT, kein stiller Ansatz der 63 €', () => {
    const d = baseData({ events: dt(18), deutschlandticket: [{ month: '2026-10', priceCents: 6300 }] });
    delete d.routes[0]!.singleFareCents;
    const item = calculateTravelExpenses(d).items.find(i => i.id === 'dticket:2026-10');
    expect(item?.status).toBe('NEEDS_INPUT');
    expect(item?.deductibleCents).toBe(0);
  });
});

describe('Übernachtung (R 9.7 LStR)', () => {
  const o = (over: object): TimelineEvent => ({ id: id('o'), type: 'OVERNIGHT', night: '2026-09-21', locationId: 'hotel', accommodation: 'HOTEL', costCents: 10000, breakfast: 'NOT_INCLUDED', receipt: true, ...over } as TimelineEvent);
  it('ohne Frühstück: volle Kosten', () => {
    expect(calculateAccommodation(baseData({ events: [o({})] })).items[0]?.deductibleCents).toBe(10000);
  });
  it('Frühstück ausgewiesen: Abzug des ausgewiesenen Betrags', () => {
    expect(calculateAccommodation(baseData({ events: [o({ breakfast: 'INCLUDED_PRICE_KNOWN', breakfastPriceCents: 1500 })] })).items[0]?.deductibleCents).toBe(8500);
  });
  it('Gesamtpreis inkl. Frühstück: Abzug 5,60 €', () => {
    expect(calculateAccommodation(baseData({ events: [o({ breakfast: 'INCLUDED_PRICE_UNKNOWN' })] })).items[0]?.deductibleCents).toBe(9440);
  });
});

describe('Arbeitsmittel und AfA', () => {
  const a = (over: Partial<Asset>): Asset => ({ id: id('a'), name: 'X', category: 'FURNITURE', purchaseDate: '2026-03-15', netCents: 50000, vatCents: 9500, businessUsePct: 100, ...over });
  it('GWG-Grenze: 800,00 € netto → Sofortabzug brutto 952 €', () => {
    const r = calculateEquipment(baseData({ assets: [a({ netCents: 80000, vatCents: 15200 })] }));
    expect(r.items[0]).toMatchObject({ category: 'EQUIPMENT', deductibleCents: 95200 });
  });
  it('800,01 € netto ohne Nutzungsdauer → NEEDS_INPUT', () => {
    const r = calculateEquipment(baseData({ assets: [a({ netCents: 80001, vatCents: 15200 })] }));
    expect(r.items[0]?.status).toBe('NEEDS_INPUT');
  });
  it('Schreibtisch 1.200 € brutto, ND 156 Monate, Kauf März 2026 → AfA 2026 zeitanteilig 10/156', () => {
    const r = calculateEquipment(baseData({ assets: [a({ netCents: 100840, vatCents: 19160, usefulLifeMonths: 156 })] }));
    expect(r.items[0]?.category).toBe('DEPRECIATION');
    expect(r.items[0]?.deductibleCents).toBe(Math.round(120000 * 10 / 156));
    expect(r.items[0]?.trace.join(' ')).toContain('AfA läuft über 2026 hinaus');
  });
  it('lineare AfA summiert exakt auf die Anschaffungskosten (keine Rundungsdrift)', () => {
    const s = linearSchedule(120000, '2026-03-15', 156);
    expect(s.reduce((x, y) => x + y.amountCents, 0)).toBe(120000);
    expect(s[0]).toMatchObject({ year: 2026, months: 10 });
  });
  it('Laptop 1.499 € (über GWG-Grenze): voller Abzug im Anschaffungsjahr (BMF 22.02.2022)', () => {
    const r = calculateEquipment(baseData({ assets: [a({ category: 'COMPUTER_HARDWARE', netCents: 125966, vatCents: 23934, purchaseDate: '2026-11-30' })] }));
    expect(r.items[0]?.deductibleCents).toBe(149900);
  });
  it('gemischte Nutzung 60 %', () => {
    const r = calculateEquipment(baseData({ assets: [a({ category: 'COMPUTER_HARDWARE', netCents: 100000, vatCents: 19000, businessUsePct: 60 })] }));
    expect(r.items[0]?.deductibleCents).toBe(71400);
  });
  it('Kauf 2025 (Computer) → 2026 kein Betrag', () => {
    const r = calculateEquipment(baseData({ assets: [a({ category: 'COMPUTER_HARDWARE', purchaseDate: '2025-12-01' })] }));
    expect(r.items[0]?.deductibleCents).toBe(0);
  });
});

describe('Tagespauschale (§ 4 Abs. 5 S. 1 Nr. 6c EStG)', () => {
  const wah = (date: string, predominantlyAtHome?: boolean): TimelineEvent => ({ id: id('h'), type: 'WORK_AT_HOME', date, predominantlyAtHome });
  it('S. 2: kein anderer Arbeitsplatz → 6 € auch am Tag mit Auswärtstätigkeit', () => {
    const r = calculateHomeOfficeDays(baseData({ events: [...dayTrip('2026-09-23', '07:15', '19:40'), wah('2026-09-23')] }));
    expect(r.items[0]?.deductibleCents).toBe(600);
  });
  it('S. 1: anderer Arbeitsplatz, „überwiegend“ nicht bestätigt → NEEDS_INPUT', () => {
    const d = baseData({ events: [wah('2026-09-23')] });
    d.stations[0]!.otherWorkplaceAvailable = 'YES';
    expect(calculateHomeOfficeDays(d).items[0]?.status).toBe('NEEDS_INPUT');
  });
  it('S. 1: bestätigt überwiegend zu Hause → 6 €', () => {
    const d = baseData({ events: [wah('2026-09-23', true)] });
    d.stations[0]!.otherWorkplaceAvailable = 'YES';
    expect(calculateHomeOfficeDays(d).items[0]?.deductibleCents).toBe(600);
  });
  it('Höchstgrenze 210 Tage = 1.260 €', () => {
    const days = Array.from({ length: 230 }, (_, i) => {
      const t = new Date(Date.UTC(2026, 0, 1 + i));
      return wah(t.toISOString().slice(0, 10));
    });
    const r = calculateHomeOfficeDays(baseData({ events: days }));
    expect(r.items.reduce((s, i) => s + i.deductibleCents, 0)).toBe(126000);
  });
  it('Monat mit Arbeitszimmer-Abzug schließt die Tagespauschale aus', () => {
    const d = baseData({ events: [wah('2026-09-23')] });
    d.assumptions.homeOfficeCenterMonths = ['2026-09'];
    expect(calculateHomeOfficeDays(d).items).toHaveLength(0);
  });
});

describe('Arbeitszimmer (§ 4 Abs. 5 S. 1 Nr. 6b EStG)', () => {
  it('ohne bestätigte Mittelpunkt-Voraussetzung nur rechnerische Darstellung', () => {
    const r = calculateHomeOfficeRoom(baseData({ homeOfficeRoom: { totalAreaSqm: 80, roomAreaSqm: 12, annualCostsCents: 1200000 } }));
    expect(r.items).toHaveLength(0);
    expect(r.comparison?.actualCents).toBe(180000);
  });
  it('6 bestätigte Monate: Jahrespauschale 630 € vs. tatsächlich 900 € → 900 €', () => {
    const d = baseData({ homeOfficeRoom: { totalAreaSqm: 80, roomAreaSqm: 12, annualCostsCents: 1200000 } });
    d.assumptions.homeOfficeCenterMonths = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'];
    const r = calculateHomeOfficeRoom(d);
    expect(r.comparison).toMatchObject({ flatCents: 63000, actualCents: 90000, chosen: 'ACTUAL' });
    expect(r.items[0]?.deductibleCents).toBe(90000);
  });
});

describe('Telefon/Internet (R 9.1 Abs. 5 LStR)', () => {
  it('20 %, höchstens 20 €/Monat', () => {
    const r = calculateTelecom(baseData({
      telecomMethod: { kind: 'FLAT_20_PCT' },
      telecomBills: [{ id: 'b1', month: '2026-01', kind: 'COMBINED', grossCents: 6000 }, { id: 'b2', month: '2026-02', kind: 'COMBINED', grossCents: 15000 }],
    }));
    expect(r.items.map(i => i.deductibleCents)).toEqual([1200, 2000]);
  });
  it('ohne gewählte Methode → Warnung, kein Betrag', () => {
    const r = calculateTelecom(baseData({ telecomBills: [{ id: 'b1', month: '2026-01', kind: 'COMBINED', grossCents: 6000 }] }));
    expect(r.items).toHaveLength(0);
    expect(r.warnings[0]?.code).toBe('MISSING_INPUT');
  });
});

describe('Sonstige Werbungskosten', () => {
  it('ohne beruflichen Zusammenhang → NEEDS_INPUT', () => {
    const r = calculateGeneralExpenses(baseData({ expenses: [{ id: 'x', date: '2026-05-01', category: 'LITERATURE', description: 'Kommentar', grossCents: 18900, businessReason: '', businessSharePct: 100, receipt: true }] }));
    expect(r.items[0]?.status).toBe('NEEDS_INPUT');
  });
});

describe('Jahresauswertung', () => {
  it('Beispieltag aus der Spezifikation vollständig', () => {
    const d = baseData({
      events: [
        { id: 'l', type: 'LEAVE_HOME', at: '2026-09-23T07:15:00+02:00' },
        trip({ id: 't1', start: '2026-09-23T07:15:00+02:00', end: '2026-09-23T07:55:00+02:00' }),
        { id: 's1', type: 'STAY', locationId: 'lg', activity: 'Sitzungsvertretung', start: '2026-09-23T08:00:00+02:00', end: '2026-09-23T16:00:00+02:00' },
        trip({ id: 't2', start: '2026-09-23T16:00:00+02:00', fromLocationId: 'lg', toLocationId: 'ag', mode: 'PUBLIC_TRANSPORT', vehicleId: undefined, costCents: 400 }),
        { id: 's2', type: 'STAY', locationId: 'ag', activity: 'Arbeitsgemeinschaft', start: '2026-09-23T16:30:00+02:00', end: '2026-09-23T19:00:00+02:00' },
        trip({ id: 't3', start: '2026-09-23T19:00:00+02:00', fromLocationId: 'ag', toLocationId: 'home', mode: 'PUBLIC_TRANSPORT', vehicleId: undefined, costCents: 400 }),
        { id: 'a', type: 'ARRIVE_HOME', at: '2026-09-23T19:40:00+02:00' },
      ],
      expenses: [{ id: 'p', date: '2026-09-23', category: 'TRAVEL_INCIDENTAL', description: 'Parkgebühr LG', grossCents: 800, businessReason: 'Parken Stationstag', businessSharePct: 100, receipt: true }],
    });
    const r = calculateAnnualExpenses(d);
    const travel = r.categories.find(c => c.category === 'TRAVEL')!;
    const meals = r.categories.find(c => c.category === 'MEALS')!;
    // 4,38 € Pkw + 4 € + 4 € ÖPNV + 8 € Parken = 20,38 €
    expect(travel.deductibleCents).toBe(438 + 400 + 400 + 800);
    expect(meals.deductibleCents).toBe(1400);
    expect(r.totalCents).toBe(2038 + 1400);
    expect(r.exceedsAllowance).toBe(false);
    expect(travel.items.length).toBe(4); // Drill-down
  });
});

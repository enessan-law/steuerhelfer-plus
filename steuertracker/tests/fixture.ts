import type { TaxYearData, TimelineEvent } from '../src/domain/types';

let n = 0;
export const id = (p = 'e') => `${p}${++n}`;

export function baseData(over: Partial<TaxYearData> = {}): TaxYearData {
  return {
    year: 2026,
    profile: { id: 'u', name: 'Test', homeLocationId: 'home', taxYear: 2026 },
    locations: [
      { id: 'home', label: 'Wohnung', kind: 'HOME', country: 'DE' },
      { id: 'lg', label: 'LG München I', kind: 'COURT', country: 'DE' },
      { id: 'ag', label: 'AG-Raum', kind: 'AG_VENUE', country: 'DE' },
      { id: 'hotel', label: 'Hotel Nürnberg', kind: 'OTHER', country: 'DE' },
      { id: 'wien', label: 'Kanzlei Wien', kind: 'LAW_FIRM', country: 'AT' },
    ],
    stations: [
      { id: 'st1', type: 'STRAF', label: 'Strafstation', from: '2026-01-01', to: '2026-12-31', otherWorkplaceAvailable: 'NO' },
    ],
    vehicles: [{ id: 'car', label: 'Pkw', kind: 'CAR' }, { id: 'moto', label: 'Motorrad', kind: 'MOTORBIKE' }],
    routes: [
      { fromLocationId: 'home', toLocationId: 'lg', routedKm: 14.6, singleFareCents: 400 },
      { fromLocationId: 'lg', toLocationId: 'ag', routedKm: 3, singleFareCents: 400 },
      { fromLocationId: 'ag', toLocationId: 'home', routedKm: 12, singleFareCents: 400 },
    ],
    assumptions: {
      firstWorkplace: { value: { kind: 'NONE' }, validFrom: '2026-01-01', validUntil: '2026-12-31', rationale: 'Nutzerentscheidung', confirmedByUser: true },
      threeMonthExpiries: [],
      homeOfficeCenterMonths: [],
    },
    events: [],
    expenses: [],
    assets: [],
    telecomBills: [],
    deutschlandticket: [],
    reimbursements: [],
    ...over,
  };
}

/** Eintägige Abwesenheit mit Aufenthalt am LG. Zeiten als "HH:MM" in Sommerzeit (+02:00) bzw. Winterzeit (+01:00). */
export function dayTrip(date: string, leave: string, arrive: string, off = '+02:00', loc = 'lg'): TimelineEvent[] {
  return [
    { id: id(), type: 'LEAVE_HOME', at: `${date}T${leave}:00${off}` },
    { id: id(), type: 'STAY', locationId: loc, activity: 'Station', start: `${date}T${leave}:00${off}`, end: `${date}T${arrive}:00${off}` },
    { id: id(), type: 'ARRIVE_HOME', at: `${date}T${arrive}:00${off}` },
  ];
}

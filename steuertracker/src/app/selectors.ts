/**
 * Lese-Hilfen für die UI (keine Steuerlogik): Ereignisse eines Tages, Tagesaggregate aus den
 * Engine-Ergebnissen, Nachschlagen von Rechtsgrundlagen.
 */
import type { Expense, Station, TaxYearData, TimelineEvent } from '../domain/types';
import type { AnnualResult } from '../engine';
import type { LineItem, Warning } from '../engine/result';
import { RULES_2026 } from '../rules/2026';
import type { TaxRule } from '../rules/types';
import { dateOf } from './timeutil';

export const RULE_BY_ID: Record<string, TaxRule<unknown>> = Object.fromEntries(
  Object.values(RULES_2026).map(r => [r.ruleId, r as TaxRule<unknown>]),
);

export function eventDate(e: TimelineEvent): string {
  switch (e.type) {
    case 'LEAVE_HOME': case 'ARRIVE_HOME': return dateOf(e.at);
    case 'TRIP': return dateOf(e.start);
    case 'STAY': return dateOf(e.start);
    case 'WORK_AT_HOME': case 'PROVIDED_MEAL': return e.date;
    case 'OVERNIGHT': return e.night;
  }
}

export function eventSortMs(e: TimelineEvent): number {
  switch (e.type) {
    case 'LEAVE_HOME': case 'ARRIVE_HOME': return Date.parse(e.at);
    case 'TRIP': return Date.parse(e.start);
    case 'STAY': return Date.parse(e.start);
    default: return Number.MAX_SAFE_INTEGER;
  }
}

export const TIMED_TYPES = new Set(['LEAVE_HOME', 'ARRIVE_HOME', 'TRIP', 'STAY']);

export function eventsOn(data: TaxYearData, date: string): TimelineEvent[] {
  return data.events.filter(e => eventDate(e) === date).sort((a, b) => {
    const d = eventSortMs(a) - eventSortMs(b);
    if (d !== 0) return d;
    // Bei gleicher Uhrzeit: Verlassen zuerst, Erreichen zuletzt
    const order = { LEAVE_HOME: 0, TRIP: 1, STAY: 2, ARRIVE_HOME: 3 } as Record<string, number>;
    return (order[a.type] ?? 9) - (order[b.type] ?? 9);
  });
}

export const expensesOn = (data: TaxYearData, date: string): Expense[] => data.expenses.filter(x => x.date === date);

export const stationOn = (data: TaxYearData, date: string): Station | undefined =>
  data.stations.find(s => s.from <= date && date <= s.to);

export const locLabel = (data: TaxYearData, id: string): string =>
  data.locations.find(l => l.id === id)?.label ?? 'Unbekannter Ort';

export interface DayAggregate {
  deductibleCents: number;
  mealCents: number;
  travelCents: number;
  open: number;
  items: LineItem[];
}

export function dayAggregates(result: AnnualResult | null): Map<string, DayAggregate> {
  const m = new Map<string, DayAggregate>();
  if (!result) return m;
  for (const c of result.categories) {
    for (const i of c.items) {
      if (!i.date) continue;
      // Monatsposten (Deutschlandticket, Telefon) gehören keinem einzelnen Tag
      if (i.id.startsWith('dticket:') || i.id.startsWith('telecom:')) continue;
      const a = m.get(i.date) ?? { deductibleCents: 0, mealCents: 0, travelCents: 0, open: 0, items: [] };
      a.items.push(i);
      if (i.status === 'OK') {
        a.deductibleCents += i.deductibleCents;
        if (i.category === 'MEALS') a.mealCents += i.deductibleCents;
        if (i.category === 'TRAVEL') a.travelCents += i.deductibleCents;
      } else a.open += 1;
      m.set(i.date, a);
    }
  }
  return m;
}

/** Warnungen, die sich auf Ereignisse/Ausgaben dieses Tages beziehen. */
export function warningsForDay(result: AnnualResult | null, ids: Set<string>, date: string): Warning[] {
  if (!result) return [];
  return result.warnings.filter(w =>
    (w.relatedIds ?? []).some(id => ids.has(id) || id === date) || w.message.includes(date),
  );
}

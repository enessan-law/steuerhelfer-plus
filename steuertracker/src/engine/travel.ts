/**
 * Fahrtkosten bei Auswärtstätigkeit (§ 9 Abs. 1 S. 3 Nr. 4a EStG) und Deutschlandticket.
 * Ohne erste Tätigkeitsstätte ist jede berufliche Fahrt Reisekosten; die Entfernungspauschale
 * (§ 9 Abs. 1 S. 3 Nr. 4 EStG) kommt nicht zur Anwendung.
 */
import { sum, type Cents, fmt } from '../domain/money';
import { berlinDateOf, monthOf, toMs } from '../domain/time';
import type { RouteEntry, TaxYearData, TripEvent } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import { reimbursementsFor, worst } from './reimbursement';
import type { CalcStatus, EngineOutput, LineItem, Warning } from './result';

const R = RULES_2026;

export function findRoute(routes: RouteEntry[], from: string, to: string): RouteEntry | undefined {
  return routes.find(r => r.fromLocationId === from && r.toLocationId === to)
    ?? routes.find(r => r.fromLocationId === to && r.toLocationId === from);
}

export function tripKm(data: TaxYearData, t: TripEvent): { km: number | null; manual: boolean } {
  if (t.actualKmOverride != null) return { km: t.actualKmOverride, manual: true };
  const r = findRoute(data.routes, t.fromLocationId, t.toLocationId);
  if (!r) return { km: null, manual: false };
  if (r.manualKm != null) return { km: r.manualKm, manual: true };
  return { km: r.routedKm ?? null, manual: false };
}

const locLabel = (data: TaxYearData, id: string) => data.locations.find(l => l.id === id)?.label ?? id;

export function calculateTravelExpenses(data: TaxYearData): EngineOutput {
  const items: LineItem[] = [];
  const warnings: Warning[] = [];
  const trips = data.events.filter((e): e is TripEvent => e.type === 'TRIP');

  for (const t of trips) {
    if (t.mode === 'DEUTSCHLANDTICKET') continue; // monatlich, siehe unten
    const date = berlinDateOf(toMs(t.start));
    const label = `${locLabel(data, t.fromLocationId)} → ${locLabel(data, t.toLocationId)}`;
    const trace: string[] = [];
    let gross: Cents = 0;
    let status: CalcStatus = 'OK';
    const ruleIds: string[] = [];

    if (t.mode === 'CAR' || t.mode === 'MOTORBIKE') {
      const vehicle = data.vehicles.find(v => v.id === t.vehicleId);
      const rule = t.mode === 'CAR' && (!vehicle || vehicle.kind === 'CAR') ? R.TRAVEL_CAR_PER_KM : R.TRAVEL_OTHER_MOTORIZED_PER_KM;
      const { km, manual } = tripKm(data, t);
      ruleIds.push(rule.ruleId);
      if (km == null) {
        status = 'NEEDS_INPUT';
        trace.push('Für diese Berechnung fehlen Angaben: Entfernung der Strecke unbekannt');
        warnings.push({ code: 'MISSING_INPUT', severity: 'WARN', relatedIds: [t.id], message: `Entfernung fehlt: ${label} (${date})` });
      } else {
        gross = Math.round(km * rule.params.centsPerKm);
        trace.push(`${km.toLocaleString('de-DE')} km × ${fmt(rule.params.centsPerKm)}/km = ${fmt(gross)}`);
        if (manual) {
          trace.push('Manuell angepasste Entfernung');
          warnings.push({ code: 'MANUAL_DISTANCE', severity: 'INFO', relatedIds: [t.id], message: `Manuell angepasste Entfernung: ${label}` });
        }
      }
    } else if (t.mode === 'WALK') {
      trace.push('Fußweg – keine Kosten');
      ruleIds.push(R.TRAVEL_ACTUAL_COSTS.ruleId);
    } else {
      ruleIds.push(R.TRAVEL_ACTUAL_COSTS.ruleId);
      if (t.costCents == null) {
        status = 'NEEDS_INPUT';
        trace.push(t.mode === 'BICYCLE'
          ? 'Fahrrad: kein pauschaler Kilometersatz – nur tatsächliche Kosten; Kosten nicht erfasst'
          : 'Für diese Berechnung fehlen Angaben: tatsächliche Fahrtkosten nicht erfasst');
        if (t.mode !== 'BICYCLE') warnings.push({ code: 'MISSING_INPUT', severity: 'WARN', relatedIds: [t.id], message: `Fahrtkosten fehlen: ${label} (${date})` });
        if (t.mode === 'BICYCLE') status = 'OK';
      } else {
        gross = t.costCents;
        trace.push(`Tatsächliche Kosten: ${fmt(gross)}`);
      }
    }

    if (t.businessTripStatus === 'UNKNOWN') {
      warnings.push({ code: 'BUSINESS_TRIP_DOCS', severity: 'INFO', relatedIds: [t.id],
        message: 'Hinweis: Bei einer Dienstreise können die dienstrechtlichen Voraussetzungen bzw. eine entsprechende Anordnung/Genehmigung des Dienstherrn relevant sein. Bewahre die entsprechenden Unterlagen auf.' });
    }

    const reimb = reimbursementsFor(data.reimbursements, { kind: 'TRIP', eventId: t.id });
    trace.push(...reimb.trace);
    items.push({
      id: `trip:${t.id}`, category: 'TRAVEL', date, label: `Fahrt ${label}`,
      grossCents: gross, reimbursedCents: reimb.cents, deductibleCents: Math.max(0, gross - reimb.cents),
      status: worst(status, reimb.status), ruleIds, trace, sourceIds: [t.id],
    });
  }

  const dt = calculateDeutschlandticket(data, trips);
  return { items: [...items, ...dt.items], warnings: [...warnings, ...dt.warnings] };
}

/** Amortisationsvergleich je Monat: min(Ticketpreis, Σ Einzelfahrpreise beruflicher Fahrten). */
export function calculateDeutschlandticket(data: TaxYearData, trips: TripEvent[]): EngineOutput {
  const items: LineItem[] = [];
  const warnings: Warning[] = [];
  const rule = R.DEUTSCHLANDTICKET_AMORTIZATION;

  for (const m of data.deutschlandticket) {
    const monthTrips = trips.filter(t => t.mode === 'DEUTSCHLANDTICKET' && monthOf(berlinDateOf(toMs(t.start))) === m.month);
    const trace: string[] = [`Ticketpreis ${m.month}: ${fmt(m.priceCents)}`, `Berufliche Fahrten mit dem Ticket: ${monthTrips.length}`];
    const missing = monthTrips.filter(t => findRoute(data.routes, t.fromLocationId, t.toLocationId)?.singleFareCents == null);
    let gross: Cents = 0;
    let status: CalcStatus = 'OK';

    if (missing.length > 0) {
      status = 'NEEDS_INPUT';
      trace.push(`Für diese Berechnung fehlen Angaben: Einzelfahrpreis für ${missing.length} Fahrt(en) nicht hinterlegt`);
      warnings.push({ code: 'MISSING_INPUT', severity: 'WARN', relatedIds: missing.map(t => t.id),
        message: `Deutschlandticket ${m.month}: Einzelfahrpreise fehlen – Amortisation nicht prüfbar.` });
    } else {
      const fares = sum(monthTrips.map(t => findRoute(data.routes, t.fromLocationId, t.toLocationId)!.singleFareCents!));
      gross = Math.min(m.priceCents, fares);
      trace.push(`Summe Einzelfahrpreise: ${fmt(fares)}`);
      trace.push(fares >= m.priceCents
        ? 'Ticket amortisiert sich durch berufliche Fahrten → voller Ticketpreis'
        : 'Ticket amortisiert sich nicht → Ansatz der Einzelfahrpreise');
    }
    const reimb = reimbursementsFor(data.reimbursements, { kind: 'DEUTSCHLANDTICKET', month: m.month });
    trace.push(...reimb.trace);
    items.push({
      id: `dticket:${m.month}`, category: 'TRAVEL', date: `${m.month}-01`, label: `Deutschlandticket ${m.month}`,
      grossCents: gross, reimbursedCents: reimb.cents, deductibleCents: Math.max(0, gross - reimb.cents),
      status: worst(status, reimb.status), ruleIds: [rule.ruleId], trace, sourceIds: monthTrips.map(t => t.id),
    });
  }
  return { items, warnings };
}

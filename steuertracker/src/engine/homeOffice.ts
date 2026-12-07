/**
 * Tagespauschale (§ 4 Abs. 5 S. 1 Nr. 6c EStG) und häusliches Arbeitszimmer (Nr. 6b).
 * Getrennt von den Reisekosten geprüft: ein Tag kann beides auslösen.
 */
import { fmt } from '../domain/money';
import { monthOf, type IsoDate } from '../domain/time';
import type { Station, TaxYearData, WorkAtHomeEvent } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import type { CalcStatus, EngineOutput, LineItem, Warning } from './result';

const R = RULES_2026;

const stationOn = (stations: Station[], d: IsoDate) => stations.find(s => s.from <= d && d <= s.to);

export function calculateHomeOfficeDays(data: TaxYearData): EngineOutput {
  const P = R.HOME_OFFICE_DAY.params;
  const warnings: Warning[] = [];
  const roomMonths = new Set(data.assumptions.homeOfficeCenterMonths);
  const days = [...new Map(
    data.events.filter((e): e is WorkAtHomeEvent => e.type === 'WORK_AT_HOME').map(e => [e.date, e]),
  ).values()].sort((a, b) => a.date.localeCompare(b.date));

  const eligible: { date: IsoDate; trace: string[]; id: string }[] = [];
  const pending: { date: IsoDate; trace: string[]; id: string }[] = [];

  for (const e of days) {
    const trace: string[] = [];
    if (roomMonths.has(monthOf(e.date))) continue; // Abzug nach Nr. 6b für diesen Monat → Tagespauschale ausgeschlossen
    if (data.assumptions.firstWorkplace.value.kind !== 'NONE') {
      trace.push('Hinweis: Rechtsannahme erste Tätigkeitsstätte vorhanden – Prüfung „keine ETS aufgesucht“ nicht implementiert');
      pending.push({ date: e.date, trace, id: e.id });
      continue;
    }
    const st = stationOn(data.stations, e.date);
    const other = st?.otherWorkplaceAvailable ?? 'UNKNOWN';
    if (other === 'NO') {
      trace.push(`Station „${st!.label}“: dauerhaft kein anderer Arbeitsplatz → Tätigwerden in der Wohnung genügt, auch bei Auswärtstätigkeit am selben Tag (Nr. 6c S. 2)`);
      eligible.push({ date: e.date, trace, id: e.id });
    } else if (other === 'YES') {
      if (e.predominantlyAtHome === true) {
        trace.push('Anderer Arbeitsplatz vorhanden; vom Nutzer bestätigt: überwiegend in der Wohnung tätig, keine erste Tätigkeitsstätte aufgesucht (Nr. 6c S. 1)');
        eligible.push({ date: e.date, trace, id: e.id });
      } else if (e.predominantlyAtHome === false) {
        continue;
      } else {
        trace.push('Für diese Berechnung fehlen Angaben: überwiegend in der Wohnung gearbeitet?');
        pending.push({ date: e.date, trace, id: e.id });
      }
    } else {
      trace.push('Für diese Berechnung fehlen Angaben: Steht in der Station dauerhaft ein anderer Arbeitsplatz zur Verfügung?');
      pending.push({ date: e.date, trace, id: e.id });
    }
  }

  if (pending.length) {
    warnings.push({ code: 'MISSING_INPUT', severity: 'WARN', relatedIds: pending.map(p => p.id),
      message: `Tagespauschale: ${pending.length} Tag(e) ohne ausreichende Angaben – noch nicht berücksichtigt.` });
  }
  const counted = eligible.slice(0, P.maxDays);
  if (eligible.length > P.maxDays) {
    warnings.push({ code: 'CAP_REACHED', severity: 'INFO',
      message: `Tagespauschale: ${eligible.length} Tage erfüllt, Höchstgrenze ${P.maxDays} Tage (${P.maxCents / 100} €).` });
  }

  const items: LineItem[] = [
    ...counted.map(d => mk(d.date, P.perDayCents, 'OK', d.trace, d.id)),
    ...eligible.slice(P.maxDays).map(d => mk(d.date, 0, 'OK', [...d.trace, 'Höchstbetrag von 210 Tagen bereits erreicht'], d.id)),
    ...pending.map(d => mk(d.date, 0, 'NEEDS_INPUT', d.trace, d.id)),
  ];
  return { items, warnings };
}

const mk = (date: IsoDate, cents: number, status: CalcStatus, trace: string[], id: string): LineItem => ({
  id: `hoday:${date}`, category: 'HOME_OFFICE', date, label: `Tagespauschale ${date}`,
  grossCents: cents, reimbursedCents: 0, deductibleCents: cents, status,
  ruleIds: [R.HOME_OFFICE_DAY.ruleId], trace: [...trace, cents ? '6,00 €' : 'nicht angesetzt'], sourceIds: [id],
});

/**
 * Arbeitszimmer: rechnerische Darstellung. Eingerechnet nur für Monate, in denen der Nutzer
 * die Mittelpunkt-Voraussetzung bestätigt hat. Wahlrecht tatsächliche Kosten vs. Jahrespauschale.
 */
export function calculateHomeOfficeRoom(data: TaxYearData): EngineOutput & {
  comparison?: { actualCents: number; flatCents: number; months: number; chosen: 'ACTUAL' | 'FLAT' };
} {
  const room = data.homeOfficeRoom;
  if (!room) return { items: [], warnings: [] };
  const months = data.assumptions.homeOfficeCenterMonths.filter(m => m.startsWith('2026')).length;
  const share = room.roomAreaSqm / room.totalAreaSqm;
  const actualFull = Math.round(room.annualCostsCents * share);
  const actual = Math.round((actualFull * months) / 12);
  const flat = Math.round((R.HOME_OFFICE_ROOM.params.annualFlatCents * months) / 12);
  const trace = [
    `Flächenanteil ${room.roomAreaSqm} m² / ${room.totalAreaSqm} m² = ${(share * 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`,
    `Anteilige Jahreskosten: ${fmt(actualFull)}`,
    `Bestätigte Monate mit Mittelpunkt-Voraussetzung: ${months}/12`,
    `Tatsächliche Kosten (zeitanteilig): ${fmt(actual)} · Jahrespauschale (1/12-Kürzung): ${fmt(flat)}`,
    'Rechnerische Darstellung – keine rechtliche Bewertung der persönlichen Voraussetzungen.',
  ];
  const warnings: Warning[] = [];
  if (months === 0) {
    warnings.push({ code: 'ROOM_CENTER_NOT_CONFIRMED', severity: 'INFO',
      message: 'Arbeitszimmer: Mittelpunkt der gesamten beruflichen Betätigung nicht bestätigt – nur rechnerische Darstellung, kein Ansatz.' });
    return { items: [], warnings, comparison: { actualCents: actualFull, flatCents: R.HOME_OFFICE_ROOM.params.annualFlatCents, months: 0, chosen: 'ACTUAL' } };
  }
  const chosen = actual >= flat ? 'ACTUAL' : 'FLAT';
  const amount = Math.max(actual, flat);
  trace.push(`Angesetzt: ${chosen === 'ACTUAL' ? 'tatsächliche Kosten' : 'Jahrespauschale'} (höherer Betrag, Wahlrecht)`);
  return {
    items: [{
      id: 'room:2026', category: 'HOME_OFFICE', label: 'Häusliches Arbeitszimmer',
      grossCents: amount, reimbursedCents: 0, deductibleCents: amount, status: 'OK',
      ruleIds: [R.HOME_OFFICE_ROOM.ruleId], trace, sourceIds: [],
    }],
    warnings,
    comparison: { actualCents: actual, flatCents: flat, months, chosen },
  };
}

/**
 * Verpflegungsmehraufwand (§ 9 Abs. 4a EStG).
 * Ergebnis je Kalendertag mit vollständiger Begründung.
 */
import { applyPct, type Cents, fmt } from '../domain/money';
import { berlinDateOf, toMs, type IsoDate } from '../domain/time';
import type { ProvidedMealEvent, TaxYearData } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import { deriveAbsences, splitByCalendarDay, type AbsencePeriod } from './absence';
import { isExpired } from './threeMonth';
import { reimbursementsFor, worst } from './reimbursement';
import type { CalcStatus, EngineOutput, LineItem, Warning } from './result';

const R = RULES_2026;

type DayKind = 'SAME_DAY' | 'ARRIVAL' | 'DEPARTURE' | 'FULL_DAY' | 'MIDNIGHT_RULE';

interface DayComponent {
  kind: DayKind;
  amountCents: Cents;
  status: CalcStatus;
  trace: string[];
  countries: Set<string>;
  absenceId: string;
}

/** Minuten an nach Fristablauf „gesperrten“ Orten innerhalb eines Tages (BMF Rz. 55: abzuziehen). */
function expiredMinutesOnDay(data: TaxYearData, a: AbsencePeriod, day: IsoDate): number {
  let m = 0;
  for (const s of a.stays) {
    if (!isExpired(data, s.locationId, day)) continue;
    const parts = splitByCalendarDay(toMs(s.start), toMs(s.end));
    m += parts.get(day) ?? 0;
  }
  return m;
}

function countriesOf(data: TaxYearData, a: AbsencePeriod): Set<string> {
  const c = new Set<string>();
  for (const s of a.stays) c.add(data.locations.find(l => l.id === s.locationId)?.country ?? 'DE');
  if (c.size === 0) c.add('DE');
  return c;
}

export function calculateMealAllowances(data: TaxYearData): EngineOutput {
  const { absences, warnings } = deriveAbsences(data);
  const P = R.MEAL_ALLOWANCE_DOMESTIC.params;
  const perDay = new Map<IsoDate, DayComponent[]>();
  const push = (d: IsoDate, c: DayComponent) => perDay.set(d, [...(perDay.get(d) ?? []), c]);

  // Eintägige Abwesenheiten je Tag sammeln (mehrere am selben Tag werden zusammengerechnet, BMF Rz. 47)
  const sameDayMinutes = new Map<IsoDate, { minutes: number; expired: number; trace: string[]; ids: string[]; countries: Set<string> }>();

  for (const a of absences) {
    const countries = countriesOf(data, a);
    const allStaysExpired = a.stays.length > 0 && a.stays.every(s => isExpired(data, s.locationId, berlinDateOf(toMs(s.start))));

    if (a.startDate === a.endDate) {
      const minutes = Math.round((a.endMs - a.startMs) / 60_000);
      const expired = expiredMinutesOnDay(data, a, a.startDate);
      const acc = sameDayMinutes.get(a.startDate) ?? { minutes: 0, expired: 0, trace: [], ids: [], countries: new Set() };
      acc.minutes += minutes;
      acc.expired += expired;
      acc.trace.push(`Abwesenheit ${fmtHm(minutes)}${expired ? ` (davon ${fmtHm(expired)} an Ort nach Ablauf der Dreimonatsfrist)` : ''}`);
      acc.ids.push(a.id);
      countries.forEach(c => acc.countries.add(c));
      sameDayMinutes.set(a.startDate, acc);
      continue;
    }

    if (a.multiDayWithOvernight) {
      if (allStaysExpired) {
        for (const d of daysOf(a)) push(d, {
          kind: 'FULL_DAY', amountCents: 0, status: 'OK', countries, absenceId: a.id,
          trace: ['Mehrtägige Auswärtstätigkeit an Ort nach bestätigtem Ablauf der Dreimonatsfrist → keine Pauschale (§ 9 Abs. 4a S. 6 EStG)'],
        });
        continue;
      }
      const partlyExpired = a.stays.some(s => isExpired(data, s.locationId, berlinDateOf(toMs(s.start))));
      const days = daysOf(a);
      days.forEach((d, i) => {
        const kind: DayKind = i === 0 ? 'ARRIVAL' : i === days.length - 1 ? 'DEPARTURE' : 'FULL_DAY';
        const amount = kind === 'FULL_DAY' ? P.fullDayCents : P.partialDayCents;
        push(d, {
          kind, amountCents: amount, countries, absenceId: a.id,
          status: partlyExpired ? 'NEEDS_INPUT' : 'OK',
          trace: [
            kind === 'ARRIVAL' ? 'Anreisetag einer mehrtägigen Auswärtstätigkeit mit Übernachtung – ohne Mindestabwesenheit'
              : kind === 'DEPARTURE' ? 'Abreisetag einer mehrtägigen Auswärtstätigkeit mit Übernachtung – ohne Mindestabwesenheit'
                : 'Zwischentag mit 24 Stunden Abwesenheit',
            ...(partlyExpired ? ['Teilweise Orte nach Ablauf der Dreimonatsfrist – bitte Zuordnung prüfen'] : []),
          ],
        });
      });
      continue;
    }

    // Mitternachtsübergreifend OHNE Übernachtung (Nachtregel)
    const split = splitByCalendarDay(a.startMs, a.endMs);
    if (split.size > 2) {
      warnings.push({
        code: 'MISSING_INPUT', severity: 'WARN', relatedIds: [a.id],
        message: `Abwesenheit ${a.startDate}–${a.endDate} umfasst mehrere Nächte ohne erfasste Übernachtung. Bitte Übernachtung ergänzen.`,
      });
      for (const d of split.keys()) push(d, { kind: 'MIDNIGHT_RULE', amountCents: 0, status: 'NEEDS_INPUT', countries, absenceId: a.id, trace: ['Übernachtung fehlt'] });
      continue;
    }
    const entries = [...split.entries()].map(([d, m]) => [d, m - expiredMinutesOnDay(data, a, d)] as [IsoDate, number]);
    const total = entries.reduce((s, [, m]) => s + m, 0);
    const [d1, m1] = entries[0]!;
    const [d2, m2] = entries[1]!;
    if (total <= P.minAbsenceMinutesExclusive) {
      push(d1, { kind: 'MIDNIGHT_RULE', amountCents: 0, status: 'OK', countries, absenceId: a.id,
        trace: [`Tätigkeit über Nacht ohne Übernachtung: insgesamt ${fmtHm(total)} – nicht mehr als 8 Stunden`] });
    } else if (m1 === m2) {
      warnings.push({
        code: 'MIDNIGHT_EQUAL_SPLIT', severity: 'WARN', relatedIds: [a.id],
        message: `Abwesenheit über Nacht ${d1}/${d2}: beide Kalendertage exakt gleich lang (${fmtHm(m1)}). Ein „überwiegender Teil“ lässt sich nicht bestimmen.`,
      });
      push(d1, { kind: 'MIDNIGHT_RULE', amountCents: 0, status: 'OPEN_LEGAL_QUESTION', countries, absenceId: a.id,
        trace: ['Nachtregel: überwiegender Kalendertag nicht bestimmbar (exakt gleiche Anteile)'] });
    } else {
      const target = m1 > m2 ? d1 : d2;
      push(target, { kind: 'MIDNIGHT_RULE', amountCents: P.partialDayCents, status: 'OK', countries, absenceId: a.id,
        trace: [`Tätigkeit über Nacht ohne Übernachtung: insgesamt ${fmtHm(total)} (${d1}: ${fmtHm(m1)}, ${d2}: ${fmtHm(m2)}) → Pauschale für den Tag mit dem überwiegenden Teil`] });
    }
  }

  for (const [d, acc] of sameDayMinutes) {
    const effective = acc.minutes - acc.expired;
    const qualifies = effective > P.minAbsenceMinutesExclusive;
    push(d, {
      kind: 'SAME_DAY', amountCents: qualifies ? P.partialDayCents : 0, status: 'OK',
      countries: acc.countries, absenceId: acc.ids.join('+'),
      trace: [
        ...acc.trace,
        ...(acc.ids.length > 1 ? ['Mehrere Auswärtstätigkeiten an einem Tag: Abwesenheitszeiten zusammengerechnet (BMF Rz. 47)'] : []),
        `Maßgebliche Abwesenheit ${fmtHm(effective)} → ${qualifies ? 'mehr als 8 Stunden' : 'nicht mehr als 8 Stunden'}`,
      ],
    });
  }

  // Je Tag: höchste Pauschale (Konkurrenzregel), dann Kürzung wegen gestellter Mahlzeiten
  const items: LineItem[] = [];
  for (const [date, comps] of [...perDay.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const foreign = comps.some(c => [...c.countries].some(x => x !== 'DE'));
    if (foreign) {
      // Bis zum geprüften Import der BMF-Tabelle (05.12.2025) und der Auslands-Sonderregeln
      // (R 9.6 Abs. 3 LStR: Auslandstagegeld hat Vorrang; letzter Tätigkeitsort; Ort vor 24 Uhr) keine Berechnung.
      const country = comps.flatMap(c => [...c.countries]).find(x => x !== 'DE')!;
      warnings.push({ code: 'FOREIGN_TABLE_MISSING', severity: 'WARN', relatedIds: [date],
        message: `Auslandstätigkeit (${country}) am ${date}: Auslandspauschalen 2026 sind noch nicht importiert – keine Berechnung.` });
      items.push(item(date, 0, 0, 'OPEN_LEGAL_QUESTION', [R.MEAL_ALLOWANCE_FOREIGN.ruleId],
        ['Auslandstagegeld 2026 noch nicht hinterlegt – keine Berechnung'], comps));
      continue;
    }
    const best = comps.reduce((a, b) => (b.amountCents > a.amountCents ? b : a));
    let amount = best.amountCents;
    const trace = [...best.trace];
    if (comps.length > 1) trace.push('Mehrere Tatbestände an diesem Tag: nur die höhere Pauschale wird angesetzt');
    trace.push(`Pauschale: ${fmt(amount)}`);

    // Kürzung (§ 9 Abs. 4a S. 8–10 EStG)
    const meals = data.events.filter((e): e is ProvidedMealEvent => e.type === 'PROVIDED_MEAL' && e.date === date);
    if (amount > 0) {
      const M = R.MEAL_REDUCTION.params;
      let reduction = 0;
      for (const m of meals) {
        if (m.providedBy !== 'EMPLOYER_OR_ON_BEHALF') {
          trace.push(`${mealLabel(m.meal)} von Dritten ohne Veranlassung des Dienstherrn – keine Kürzung`);
          continue;
        }
        const pct = m.meal === 'BREAKFAST' ? M.breakfastPct : m.meal === 'LUNCH' ? M.lunchPct : M.dinnerPct;
        const base = applyPct(R.MEAL_ALLOWANCE_DOMESTIC.params.fullDayCents, pct);
        const r = Math.max(0, base - (m.copaymentCents ?? 0));
        reduction += r;
        trace.push(`${mealLabel(m.meal)} gestellt: Kürzung ${fmt(base)}` +
          (m.copaymentCents ? ` − Zuzahlung ${fmt(m.copaymentCents)} = ${fmt(r)}` : ''));
      }
      if (reduction > 0) {
        const before = amount;
        amount = Math.max(0, amount - reduction);
        trace.push(`Nach Kürzung: ${fmt(amount)}${before - reduction < 0 ? ' (nicht unter 0 €)' : ''}`);
      }
    }

    const reimb = reimbursementsFor(data.reimbursements, { kind: 'MEAL_ALLOWANCE', date });
    trace.push(...reimb.trace);
    const deductible = Math.max(0, amount - reimb.cents);
    const status = worst(...comps.map(c => c.status), reimb.status);
    const ruleIds = [R.MEAL_ALLOWANCE_DOMESTIC.ruleId, ...(meals.length ? [R.MEAL_REDUCTION.ruleId] : []),
      ...(data.assumptions.threeMonthExpiries.length ? [R.THREE_MONTH_RULE.ruleId] : [])];
    items.push({ ...item(date, amount, reimb.cents, status, ruleIds, trace, comps), deductibleCents: deductible });
  }

  return { items, warnings: warnings as Warning[] };
}

function item(date: IsoDate, gross: Cents, reimb: Cents, status: CalcStatus, ruleIds: string[], trace: string[], comps: DayComponent[]): LineItem {
  return {
    id: `meal:${date}`, category: 'MEALS', date, label: `Verpflegungspauschale ${date}`,
    grossCents: gross, reimbursedCents: reimb, deductibleCents: Math.max(0, gross - reimb),
    status, ruleIds, trace, sourceIds: comps.map(c => c.absenceId),
  };
}

function daysOf(a: AbsencePeriod): IsoDate[] {
  return [...splitByCalendarDay(a.startMs, a.endMs).keys()];
}

const mealLabel = (m: string) => (m === 'BREAKFAST' ? 'Frühstück' : m === 'LUNCH' ? 'Mittagessen' : 'Abendessen');
const fmtHm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;

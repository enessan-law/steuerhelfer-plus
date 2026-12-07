/**
 * Arbeitsmittel (§ 9 Abs. 1 S. 3 Nr. 6, 7 EStG), GWG (R 9.12 LStR),
 * Computerhardware/Software (BMF v. 22.02.2022), lineare AfA (§ 7 Abs. 1 EStG).
 */
import { applyPct, type Cents, fmt } from '../domain/money';
import type { Asset, TaxYearData } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import { reimbursementsFor, worst } from './reimbursement';
import type { CalcStatus, EngineOutput, LineItem, Warning } from './result';

const R = RULES_2026;
const YEAR = 2026;

export interface DepreciationYear { year: number; months: number; amountCents: Cents; }
export interface DepreciationSchedule {
  assetId: string;
  method: 'IMMEDIATE_COMPUTER' | 'IMMEDIATE_GWG' | 'LINEAR';
  years: DepreciationYear[];   // bereits auf beruflichen Anteil umgerechnet
}

/** Lineare AfA, monatsgenau ab Anschaffungsmonat; kumulativ gerundet (keine Rundungsdrift). */
export function linearSchedule(grossCents: Cents, purchaseDate: string, lifeMonths: number): DepreciationYear[] {
  const [y, m] = purchaseDate.split('-').map(Number) as [number, number];
  const startIndex = y * 12 + (m - 1);
  const out: DepreciationYear[] = [];
  let prevCum = 0;
  for (let year = y; ; year++) {
    const endIndexExcl = (year + 1) * 12;
    const elapsed = Math.min(lifeMonths, Math.max(0, endIndexExcl - startIndex));
    const cum = Math.round((grossCents * elapsed) / lifeMonths);
    const monthsThisYear = elapsed - Math.min(lifeMonths, Math.max(0, year * 12 - startIndex));
    out.push({ year, months: monthsThisYear, amountCents: cum - prevCum });
    prevCum = cum;
    if (elapsed >= lifeMonths) break;
  }
  return out;
}

export function scheduleFor(a: Asset): { schedule?: DepreciationSchedule; status: CalcStatus; trace: string[]; ruleIds: string[] } {
  const gross = a.netCents + a.vatCents;
  const purchaseYear = Number(a.purchaseDate.slice(0, 4));
  const trace = [`Anschaffungskosten ${fmt(gross)} (netto ${fmt(a.netCents)}), Kauf ${a.purchaseDate}`];

  if (a.category === 'COMPUTER_HARDWARE' || a.category === 'SOFTWARE') {
    trace.push('Computerhardware/Software: Nutzungsdauer 1 Jahr; volle Abschreibung im Anschaffungsjahr nicht beanstandet (BMF v. 22.02.2022 Rz. 1.4)');
    return {
      schedule: { assetId: a.id, method: 'IMMEDIATE_COMPUTER', years: [{ year: purchaseYear, months: 12, amountCents: gross }] },
      status: 'OK', trace, ruleIds: [R.COMPUTER_ONE_YEAR.ruleId],
    };
  }
  if (a.netCents <= R.GWG_IMMEDIATE.params.netThresholdCents) {
    trace.push('Kosten ohne USt ≤ 800 € → Sofortabzug der Kosten inkl. USt (R 9.12 S. 1 LStR)');
    return {
      schedule: { assetId: a.id, method: 'IMMEDIATE_GWG', years: [{ year: purchaseYear, months: 12, amountCents: gross }] },
      status: 'OK', trace, ruleIds: [R.GWG_IMMEDIATE.ruleId],
    };
  }
  if (!a.usefulLifeMonths) {
    trace.push('Für diese Berechnung fehlen Angaben: Nutzungsdauer laut amtlicher AfA-Tabelle AV');
    return { status: 'NEEDS_INPUT', trace, ruleIds: [R.DEPRECIATION_LINEAR.ruleId] };
  }
  trace.push(`Kosten ohne USt > 800 € → lineare AfA über ${a.usefulLifeMonths} Monate, zeitanteilig ab Anschaffungsmonat`);
  return {
    schedule: { assetId: a.id, method: 'LINEAR', years: linearSchedule(gross, a.purchaseDate, a.usefulLifeMonths) },
    status: 'OK', trace, ruleIds: [R.DEPRECIATION_LINEAR.ruleId],
  };
}

export function calculateEquipment(data: TaxYearData): EngineOutput & { schedules: DepreciationSchedule[] } {
  const items: LineItem[] = [];
  const warnings: Warning[] = [];
  const schedules: DepreciationSchedule[] = [];

  for (const a of data.assets) {
    const s = scheduleFor(a);
    const trace = [...s.trace];
    if (a.category === 'SMARTPHONE') {
      warnings.push({ code: 'SMARTPHONE_NOT_IN_BMF_LIST', severity: 'INFO', relatedIds: [a.id],
        message: `„${a.name}“: Smartphones sind im Katalog des BMF-Schreibens vom 22.02.2022 nicht ausdrücklich genannt – es gelten die allgemeinen Regeln (GWG bzw. AfA).` });
    }
    if (a.businessUsePct < 10) {
      warnings.push({ code: 'LOW_BUSINESS_SHARE', severity: 'WARN', relatedIds: [a.id],
        message: `„${a.name}“: beruflicher Anteil unter 10 %. Bei nur untergeordneter beruflicher Nutzung kann der Abzug insgesamt entfallen – bitte prüfen.` });
    }
    let amount: Cents = 0;
    let status: CalcStatus = s.status;
    if (s.schedule) {
      const scaled = { ...s.schedule, years: s.schedule.years.map(y => ({ ...y, amountCents: applyPct(y.amountCents, a.businessUsePct) })) };
      schedules.push(scaled);
      const thisYear = scaled.years.find(y => y.year === YEAR);
      amount = thisYear?.amountCents ?? 0;
      trace.push(`Beruflicher Anteil ${a.businessUsePct} % → ${YEAR}: ${fmt(amount)}`);
      const later = scaled.years.filter(y => y.year > YEAR && y.amountCents > 0);
      if (later.length) trace.push(`AfA läuft über ${YEAR} hinaus: ${later.map(y => `${y.year}: ${fmt(y.amountCents)}`).join(', ')}`);
      if (!thisYear) trace.push(`Keine Abschreibung im Jahr ${YEAR}`);
    }
    const reimb = reimbursementsFor(data.reimbursements, { kind: 'ASSET', assetId: a.id });
    trace.push(...reimb.trace);
    const category = s.schedule?.method === 'LINEAR' ? 'DEPRECIATION' : 'EQUIPMENT';
    items.push({
      id: `asset:${a.id}`, category, date: a.purchaseDate, label: a.name,
      grossCents: amount, reimbursedCents: reimb.cents, deductibleCents: Math.max(0, amount - reimb.cents),
      status: worst(status, reimb.status), ruleIds: s.ruleIds, trace, sourceIds: [a.id],
    });
  }
  return { items, warnings, schedules };
}

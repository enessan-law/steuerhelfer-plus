/**
 * Telekommunikation (R 9.1 Abs. 5 LStR) und sonstige tatsächliche Werbungskosten.
 */
import { applyPct, sum, fmt } from '../domain/money';
import type { ExpenseCategory, TaxYearData } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import { reimbursementsFor, worst } from './reimbursement';
import type { Category, EngineOutput, LineItem, Warning } from './result';

const R = RULES_2026;

export function calculateTelecom(data: TaxYearData): EngineOutput {
  const method = data.telecomMethod;
  const bills = data.telecomBills.filter(b => b.month.startsWith('2026'));
  if (!bills.length) return { items: [], warnings: [] };
  if (!method) {
    return {
      items: [], warnings: [{ code: 'MISSING_INPUT', severity: 'WARN', message: 'Telefon/Internet: Berechnungsmethode wählen (Pauschal 20 %, Dreimonatsdurchschnitt oder Einzelnachweis).' }],
    };
  }
  const P = R.TELECOM.params;
  const months = [...new Set(bills.map(b => b.month))].sort();
  const monthTotal = (m: string) => sum(bills.filter(b => b.month === m).map(b => b.grossCents));
  const items: LineItem[] = [];

  let avg: number | undefined;
  if (method.kind === 'FLAT_20_PCT_AVG_3M') {
    const three = method.months.map(monthTotal);
    avg = Math.min(P.flatMaxPerMonthCents, applyPct(Math.round(sum(three) / 3), P.flatPct));
  }

  for (const m of months) {
    const total = monthTotal(m);
    const trace = [`Rechnungsbeträge ${m}: ${fmt(total)}`];
    let amount: number;
    if (method.kind === 'FLAT_20_PCT') {
      amount = Math.min(P.flatMaxPerMonthCents, applyPct(total, P.flatPct));
      trace.push(`20 % = ${fmt(applyPct(total, P.flatPct))}, höchstens 20 € → ${fmt(amount)} (R 9.1 Abs. 5 S. 4 LStR)`);
    } else if (method.kind === 'FLAT_20_PCT_AVG_3M') {
      amount = avg!;
      trace.push(`Monatsdurchschnitt aus ${method.months.join(', ')} → ${fmt(amount)} (R 9.1 Abs. 5 S. 5 LStR)`);
    } else {
      amount = applyPct(total, method.businessSharePct);
      trace.push(`Nachgewiesener beruflicher Anteil ${method.businessSharePct} % → ${fmt(amount)} (R 9.1 Abs. 5 S. 2 LStR)`);
    }
    const reimb = reimbursementsFor(data.reimbursements, { kind: 'TELECOM', month: m });
    trace.push(...reimb.trace);
    items.push({
      id: `telecom:${m}`, category: 'TELECOM', date: `${m}-01`, label: `Telefon/Internet ${m}`,
      grossCents: amount, reimbursedCents: reimb.cents, deductibleCents: Math.max(0, amount - reimb.cents),
      status: reimb.status, ruleIds: [R.TELECOM.ruleId], trace, sourceIds: bills.filter(b => b.month === m).map(b => b.id),
    });
  }
  return { items, warnings: [] };
}

const CAT: Record<ExpenseCategory, Category> = {
  TRAVEL_INCIDENTAL: 'TRAVEL',
  TRAINING: 'TRAINING',
  LITERATURE: 'TRAINING',
  WORK_EQUIPMENT_SMALL: 'EQUIPMENT',
  PROFESSIONAL_ASSOC: 'OTHER',
  APPLICATION: 'OTHER',
  TAX_ADVICE: 'OTHER',
  OTHER: 'OTHER',
};

export function calculateGeneralExpenses(data: TaxYearData): EngineOutput {
  const warnings: Warning[] = [];
  const items: LineItem[] = data.expenses.filter(e => e.date.startsWith('2026')).map(e => {
    const amount = applyPct(e.grossCents, e.businessSharePct);
    const trace = [
      `Betrag ${fmt(e.grossCents)} × beruflicher Anteil ${e.businessSharePct} % = ${fmt(amount)}`,
      `Beruflicher Zusammenhang: ${e.businessReason || '— nicht angegeben —'}`,
    ];
    let status = worst();
    if (!e.businessReason) {
      status = 'NEEDS_INPUT';
      warnings.push({ code: 'MISSING_INPUT', severity: 'WARN', relatedIds: [e.id],
        message: `„${e.description}“: Die berufliche Veranlassung muss nachgewiesen werden können – bitte beruflichen Zusammenhang angeben.` });
    }
    if (e.category === 'TAX_ADVICE') trace.push('Nur der auf die Einkünfte aus nichtselbständiger Arbeit entfallende Teil ist Werbungskosten – Anteil bitte entsprechend erfassen.');
    if (!e.receipt) warnings.push({ code: 'KEEP_RECEIPTS', severity: 'INFO', relatedIds: [e.id],
      message: 'ℹ️ Bewahre die Rechnung und einen geeigneten Nachweis der beruflichen Veranlassung auf.' });
    const reimb = reimbursementsFor(data.reimbursements, { kind: 'EXPENSE', expenseId: e.id });
    trace.push(...reimb.trace);
    return {
      id: `expense:${e.id}`, category: CAT[e.category], date: e.date, label: e.description,
      grossCents: amount, reimbursedCents: reimb.cents, deductibleCents: Math.max(0, amount - reimb.cents),
      status: worst(status, reimb.status),
      ruleIds: [e.category === 'TRAVEL_INCIDENTAL' ? R.TRAVEL_INCIDENTAL.ruleId : R.GENERAL_EXPENSES.ruleId],
      trace, sourceIds: [e.id],
    };
  });
  return { items, warnings };
}

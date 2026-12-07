import { fmt, type Cents } from '../domain/money';
import type { Reimbursement, ReimbursementTarget } from '../domain/types';
import type { CalcStatus } from './result';

const sameTarget = (a: ReimbursementTarget, b: ReimbursementTarget): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export interface ReimbursementResult {
  cents: Cents;
  status: CalcStatus;
  trace: string[];
  ids: string[];
}

/**
 * Summe der einem Vorgang zugeordneten Erstattungen.
 * Steuerfreie Erstattungen mindern den Abzug (§ 3c Abs. 1 EStG).
 * Ist der Steuerstatus unbekannt, wird vorsichtig gemindert und der Vorgang als NEEDS_INPUT markiert –
 * keine stille Annahme.
 */
export function reimbursementsFor(
  all: Reimbursement[], target: ReimbursementTarget,
): ReimbursementResult {
  const hits = all.filter(r => sameTarget(r.target, target));
  let c = 0;
  let status: CalcStatus = 'OK';
  const trace: string[] = [];
  for (const r of hits) {
    if (r.taxFree === 'NO') {
      trace.push(`Erstattung ${r.id} (${fmt(r.amountCents)}) steuerpflichtig – keine Minderung`);
      continue;
    }
    c += r.amountCents;
    if (r.taxFree === 'UNKNOWN') {
      status = 'NEEDS_INPUT';
      trace.push(`Erstattung ${r.id}: Steuerstatus unbekannt – vorsorglich abgezogen, bitte klären`);
    } else {
      trace.push(`Steuerfreie Erstattung ${r.id}: −${fmt(r.amountCents)}`);
    }
  }
  return { cents: c, status, trace, ids: hits.map(h => h.id) };
}

export const worst = (...s: CalcStatus[]): CalcStatus =>
  s.includes('OPEN_LEGAL_QUESTION') ? 'OPEN_LEGAL_QUESTION' : s.includes('NEEDS_INPUT') ? 'NEEDS_INPUT' : 'OK';

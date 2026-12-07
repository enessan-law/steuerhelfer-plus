/**
 * Übernachtungskosten (§ 9 Abs. 1 S. 3 Nr. 5a EStG; R 9.7 LStR).
 * Nur tatsächliche Kosten; Verpflegungsanteile werden herausgerechnet.
 */
import { applyPct, fmt } from '../domain/money';
import type { OvernightEvent, TaxYearData } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import { reimbursementsFor, worst } from './reimbursement';
import type { CalcStatus, EngineOutput, LineItem, Warning } from './result';

const R = RULES_2026;

export function calculateAccommodation(data: TaxYearData): EngineOutput {
  const items: LineItem[] = [];
  const warnings: Warning[] = [];
  for (const o of data.events.filter((e): e is OvernightEvent => e.type === 'OVERNIGHT')) {
    const loc = data.locations.find(l => l.id === o.locationId);
    const trace: string[] = [`Rechnungsbetrag: ${fmt(o.costCents)}`];
    let status: CalcStatus = 'OK';
    let net = o.costCents;

    if (o.accommodation === 'PRIVATE' && o.costCents === 0) trace.push('Private Übernachtung ohne Kosten');

    const foreign = (loc?.country ?? 'DE') !== 'DE';
    const fullDay = R.MEAL_ALLOWANCE_DOMESTIC.params.fullDayCents;
    const P = R.ACCOMMODATION.params;

    if (o.breakfast === 'INCLUDED_PRICE_KNOWN') {
      if (o.breakfastPriceCents == null) {
        status = 'NEEDS_INPUT';
        trace.push('Für diese Berechnung fehlen Angaben: Frühstückspreis');
      } else {
        net -= o.breakfastPriceCents;
        trace.push(`Frühstück laut Rechnung: −${fmt(o.breakfastPriceCents)}`);
      }
    } else if (o.breakfast === 'INCLUDED_PRICE_UNKNOWN' || (o.otherMealsIncludedUnknownPrice?.length ?? 0) > 0) {
      if (foreign) {
        status = 'OPEN_LEGAL_QUESTION';
        trace.push('Ausland: Kürzung richtet sich nach dem Auslandstagegeld – Tabelle 2026 noch nicht importiert');
      } else {
        if (o.breakfast === 'INCLUDED_PRICE_UNKNOWN') {
          const k = applyPct(fullDay, P.breakfastPct);
          net -= k;
          trace.push(`Frühstück im Gesamtpreis, Preis nicht feststellbar: −${fmt(k)} (20 % von 28 €, R 9.7 Abs. 1 S. 4 LStR)`);
        }
        for (const m of o.otherMealsIncludedUnknownPrice ?? []) {
          const k = applyPct(fullDay, m === 'LUNCH' ? P.lunchPct : P.dinnerPct);
          net -= k;
          trace.push(`${m === 'LUNCH' ? 'Mittagessen' : 'Abendessen'} im Gesamtpreis: −${fmt(k)} (40 % von 28 €)`);
        }
      }
    }
    net = Math.max(0, net);
    if (!o.receipt) {
      warnings.push({ code: 'KEEP_RECEIPTS', severity: 'INFO', relatedIds: [o.id],
        message: 'Hinweis: Bewahre die entsprechenden Rechnungen, Aufzeichnungen und sonstigen Nachweise auf. Die Anwendung ersetzt keine steuerliche Beleg-/Nachweisführung.' });
    }
    const reimb = reimbursementsFor(data.reimbursements, { kind: 'OVERNIGHT', eventId: o.id });
    trace.push(...reimb.trace);
    items.push({
      id: `overnight:${o.id}`, category: 'ACCOMMODATION', date: o.night,
      label: `Übernachtung ${loc?.label ?? o.locationId}`,
      grossCents: net, reimbursedCents: reimb.cents, deductibleCents: Math.max(0, net - reimb.cents),
      status: worst(status, reimb.status), ruleIds: [R.ACCOMMODATION.ruleId], trace, sourceIds: [o.id],
    });
  }
  return { items, warnings };
}

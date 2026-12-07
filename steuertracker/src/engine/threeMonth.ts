/**
 * Dreimonatsfrist (§ 9 Abs. 4a S. 6–7 EStG; BMF v. 25.11.2020 Rz. 52 ff.)
 *
 * Die Engine ERKENNT nur Kandidaten und warnt. Gekürzt wird erst, wenn der Nutzer den
 * Fristablauf für einen Ort bestätigt hat (LegalAssumptions.threeMonthExpiries).
 *
 * Operationalisierung (Tatsachenzählung):
 *  - Frist beginnt erst in einer Woche mit Tätigkeit an ≥ 3 Tagen an diesem Ort.
 *  - Lücke ohne Tätigkeit an diesem Ort von ≥ 28 Tagen → Neubeginn (Grund unerheblich).
 *  - Ex-post: Kandidat, sobald nach Fristbeginn + 3 Monaten noch Tätigkeit dokumentiert ist.
 */
import { addMonths, daysBetween, isoWeekKey, toMs, berlinDateOf, type IsoDate } from '../domain/time';
import type { StayEvent, TaxYearData } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import type { Warning } from './result';

export interface ThreeMonthCandidate {
  locationId: string;
  runStart: IsoDate;          // erster Tag der ersten Woche mit ≥ 3 Tagen
  potentialExpiry: IsoDate;   // runStart + 3 Monate
  lastVisit: IsoDate;
}

export function detectThreeMonthCandidates(data: TaxYearData): { candidates: ThreeMonthCandidate[]; warnings: Warning[] } {
  const p = RULES_2026.THREE_MONTH_RULE.params;
  const byLoc = new Map<string, Set<IsoDate>>();
  for (const e of data.events) {
    if (e.type !== 'STAY') continue;
    const s = e as StayEvent;
    const d = berlinDateOf(toMs(s.start));
    if (!byLoc.has(s.locationId)) byLoc.set(s.locationId, new Set());
    byLoc.get(s.locationId)!.add(d);
  }

  const candidates: ThreeMonthCandidate[] = [];
  for (const [locationId, set] of byLoc) {
    const dates = [...set].sort();
    // In Läufe zerlegen (Lücke ≥ 28 Tage = Neubeginn)
    const runs: IsoDate[][] = [];
    for (const d of dates) {
      const run = runs[runs.length - 1];
      const prev = run?.[run.length - 1];
      if (!run || !prev || daysBetween(prev, d) >= p.interruptionDays) runs.push([d]);
      else run.push(d);
    }
    for (const run of runs) {
      const perWeek = new Map<string, IsoDate[]>();
      for (const d of run) {
        const k = isoWeekKey(d);
        perWeek.set(k, [...(perWeek.get(k) ?? []), d]);
      }
      const firstQualifying = [...perWeek.values()].find(ds => ds.length >= p.minDaysPerWeek);
      if (!firstQualifying) continue;
      const runStart = firstQualifying[0]!;
      const potentialExpiry = addMonths(runStart, p.months);
      const lastVisit = run[run.length - 1]!;
      if (lastVisit >= potentialExpiry) candidates.push({ locationId, runStart, potentialExpiry, lastVisit });
    }
  }

  const warnings: Warning[] = candidates
    .filter(c => !data.assumptions.threeMonthExpiries.some(x => x.locationId === c.locationId))
    .map(c => {
      const label = data.locations.find(l => l.id === c.locationId)?.label ?? c.locationId;
      return {
        code: 'THREE_MONTH_CANDIDATE' as const,
        severity: 'WARN' as const,
        relatedIds: [c.locationId],
        message:
          `⚠️ Für „${label}“ kann die Dreimonatsfrist relevant sein: regelmäßige Tätigkeit (≥ 3 Tage/Woche) seit ${c.runStart}, ` +
          `mögliches Fristende ${c.potentialExpiry}, letzte dokumentierte Tätigkeit ${c.lastVisit}. ` +
          `Bitte die Voraussetzungen prüfen und den Fristablauf ggf. bestätigen. Bis dahin wird nicht gekürzt.`,
      };
    });
  return { candidates, warnings };
}

/** Ist der Ort an diesem Tag nach bestätigtem Fristablauf gesperrt? */
export const isExpired = (data: TaxYearData, locationId: string, date: IsoDate): boolean =>
  data.assumptions.threeMonthExpiries.some(x => x.locationId === locationId && date >= x.expiredFrom);

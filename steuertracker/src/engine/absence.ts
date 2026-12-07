/**
 * Leitet Abwesenheitszeiträume (Auswärtstätigkeiten) aus „Wohnung verlassen“ / „Wohnung erreicht“ ab.
 * Nicht gespeichert – immer aus den Tatsachen berechnet.
 */
import { berlinDateOf, berlinMidnight, addDays, toMs, type IsoDate } from '../domain/time';
import type { OvernightEvent, StayEvent, TaxYearData } from '../domain/types';
import type { Warning } from './result';

export interface AbsencePeriod {
  id: string;
  startMs: number;
  endMs: number;
  startDate: IsoDate;
  endDate: IsoDate;
  stays: StayEvent[];
  overnights: OvernightEvent[];
  /** Mehrtägig MIT Übernachtung (§ 9 Abs. 4a S. 3 Nr. 2 EStG) */
  multiDayWithOvernight: boolean;
}

/** Aufteilung eines Zeitraums auf Berliner Kalendertage (in Minuten, echte verstrichene Zeit). */
export function splitByCalendarDay(startMs: number, endMs: number): Map<IsoDate, number> {
  const out = new Map<IsoDate, number>();
  let cursor = startMs;
  while (cursor < endMs) {
    const day = berlinDateOf(cursor);
    const nextMidnight = berlinMidnight(addDays(day, 1));
    const segEnd = Math.min(endMs, nextMidnight);
    out.set(day, (out.get(day) ?? 0) + Math.round((segEnd - cursor) / 60_000));
    cursor = segEnd;
  }
  return out;
}

export function deriveAbsences(data: TaxYearData): { absences: AbsencePeriod[]; warnings: Warning[] } {
  const warnings: Warning[] = [];
  const markers = data.events
    .filter(e => e.type === 'LEAVE_HOME' || e.type === 'ARRIVE_HOME')
    .map(e => ({ e, ms: toMs((e as { at: string }).at) }))
    .sort((a, b) => a.ms - b.ms);

  const absences: AbsencePeriod[] = [];
  let open: { id: string; ms: number } | null = null;

  for (const m of markers) {
    if (m.e.type === 'LEAVE_HOME') {
      if (open) {
        warnings.push({
          code: 'MISSING_INPUT', severity: 'WARN', relatedIds: [open.id],
          message: `„Wohnung verlassen“ am ${berlinDateOf(open.ms)} ohne zugehöriges „Wohnung erreicht“.`,
        });
      }
      open = { id: m.e.id, ms: m.ms };
    } else {
      if (!open) {
        warnings.push({
          code: 'MISSING_INPUT', severity: 'WARN', relatedIds: [m.e.id],
          message: `„Wohnung erreicht“ am ${berlinDateOf(m.ms)} ohne vorheriges „Wohnung verlassen“.`,
        });
        continue;
      }
      absences.push(buildAbsence(data, open.id, open.ms, m.ms));
      open = null;
    }
  }
  if (open) {
    warnings.push({
      code: 'MISSING_INPUT', severity: 'WARN', relatedIds: [open.id],
      message: `Abwesenheit ab ${berlinDateOf(open.ms)} noch nicht abgeschlossen („Wohnung erreicht“ fehlt).`,
    });
  }
  return { absences, warnings };
}

function buildAbsence(data: TaxYearData, id: string, startMs: number, endMs: number): AbsencePeriod {
  const stays = data.events.filter(
    (e): e is StayEvent => e.type === 'STAY' && toMs(e.start) >= startMs && toMs(e.end) <= endMs,
  );
  const startDate = berlinDateOf(startMs);
  const endDate = berlinDateOf(endMs - 1);
  const overnights = data.events.filter(
    (e): e is OvernightEvent => e.type === 'OVERNIGHT' && e.night >= startDate && e.night < endDate,
  );
  return {
    id, startMs, endMs, startDate, endDate, stays, overnights,
    multiDayWithOvernight: startDate !== endDate && overnights.length > 0,
  };
}

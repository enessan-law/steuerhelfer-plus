import { useMemo } from 'react';
import { eur } from '../format';
import { Icon } from '../icons';
import { go } from '../router';
import { dayAggregates, eventDate, stationOn } from '../selectors';
import { useStore } from '../store';
import { MONTHS, WEEKDAYS, todayBerlin } from '../timeutil';
import { Notice } from '../ui';

export function CalendarPage({ month }: { month: string }) {
  const { data, result, engineError } = useStore();
  const [y, m] = month.split('-').map(Number) as [number, number];
  const agg = useMemo(() => dayAggregates(result), [result]);

  const eventCount = useMemo(() => {
    const c = new Map<string, { trips: number; stays: number; home: boolean; overnight: boolean }>();
    for (const e of data.events) {
      const d = eventDate(e);
      const x = c.get(d) ?? { trips: 0, stays: 0, home: false, overnight: false };
      if (e.type === 'TRIP') x.trips++;
      if (e.type === 'STAY') x.stays++;
      if (e.type === 'WORK_AT_HOME') x.home = true;
      if (e.type === 'OVERNIGHT') x.overnight = true;
      c.set(d, x);
    }
    for (const x of data.expenses) {
      if (!c.has(x.date)) c.set(x.date, { trips: 0, stays: 0, home: false, overnight: false });
    }
    return c;
  }, [data]);

  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);

  const today = todayBerlin();
  const monthTotal = [...agg.entries()].filter(([d]) => d.startsWith(month)).reduce((s, [, a]) => s + a.deductibleCents, 0);
  const monthOpen = [...agg.entries()].filter(([d]) => d.startsWith(month)).reduce((s, [, a]) => s + a.open, 0);
  const documented = [...eventCount.keys()].filter(d => d.startsWith(month)).length;
  const prev = m > 1 ? `2026-${String(m - 1).padStart(2, '0')}` : null;
  const next = m < 12 ? `2026-${String(m + 1).padStart(2, '0')}` : null;
  const needsSetup = data.locations.length < 2;

  return (
    <>
      <div className="page-head">
        <div className="cal-head">
          <button className="icon-btn" aria-label="Vorheriger Monat" disabled={!prev} onClick={() => prev && go(`kalender/${prev}`)}><Icon name="chevLeft" /></button>
          <h1>{MONTHS[m - 1]} {y}</h1>
          <button className="icon-btn" aria-label="Nächster Monat" disabled={!next} onClick={() => next && go(`kalender/${next}`)}><Icon name="chevRight" /></button>
        </div>
        <div className="row small">
          <span className="badge">{documented} Tage dokumentiert</span>
          <span className="badge ok">{eur(monthTotal)} im Monat</span>
          {monthOpen > 0 && <span className="badge warn">{monthOpen === 1 ? '1 offener Punkt' : `${monthOpen} offene Punkte`}</span>}
          {today.startsWith('2026') && <button className="btn sm" onClick={() => go(`tag/${today}`)}>Heute erfassen</button>}
        </div>
      </div>

      <nav className="month-strip" aria-label="Monate 2026">
        {MONTHS.map((n, i) => {
          const k = `2026-${String(i + 1).padStart(2, '0')}`;
          return <a key={k} href={`#/kalender/${k}`} className={k === month ? 'on' : ''}>{n.slice(0, 3)}</a>;
        })}
      </nav>

      {engineError && <div style={{ marginBottom: 12 }}><Notice kind="warn">Berechnung nicht möglich: {engineError}</Notice></div>}
      {needsSetup && (
        <div style={{ marginBottom: 14 }}>
          <Notice kind="info">
            <p>Erster Schritt: Lege unter <a href="#/einstellungen/orte">Einstellungen → Orte</a> deine Tätigkeitsorte an (z. B. Gericht, AG-Raum)
              und unter <a href="#/einstellungen/stationen">Stationen</a> deine Stationszeiträume. Danach klickst du hier auf einen Tag.</p>
          </Notice>
        </div>
      )}

      <div className="cal-grid" role="grid" aria-label={`Kalender ${MONTHS[m - 1]} ${y}`}>
        {WEEKDAYS.map(w => <div key={w} className="cal-wd" role="columnheader">{w}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={`x${i}`} className="cal-day out" aria-hidden="true" />;
          const a = agg.get(d);
          const ev = eventCount.get(d);
          const wd = (lead + Number(d.slice(8)) - 1) % 7;
          const st = stationOn(data, d);
          const cls = ['cal-day', wd >= 5 ? 'weekend' : '', d === today ? 'today' : ''].join(' ');
          return (
            <button key={d} className={cls} role="gridcell" onClick={() => go(`tag/${d}`)}
              aria-label={`${Number(d.slice(8))}. ${MONTHS[m - 1]}${a ? `, ${eur(a.deductibleCents)}` : ''}${a?.open ? `, ${a.open} offene Punkte` : ''}`}>
              <span className="dnum">{Number(d.slice(8))}</span>
              {st && wd < 5 && <span className="station-tag">{st.label}</span>}
              {ev && (
                <span className="chips">
                  {ev.trips > 0 && <span className="chip">{ev.trips} Fahrt{ev.trips > 1 ? 'en' : ''}</span>}
                  {ev.home && <span className="chip">Wohnung</span>}
                  {ev.overnight && <span className="chip">Übernachtung</span>}
                </span>
              )}
              {a && a.deductibleCents > 0 && <span className="amount num">{eur(a.deductibleCents)}</span>}
              {a && a.open > 0 && <span className="dot-open" title="Offene Punkte" />}
            </button>
          );
        })}
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--accent)' }} />Betrag = berechnete Werbungskosten des Tages</span>
        <span><i style={{ background: 'var(--warn)' }} />offene Punkte (Angaben fehlen / rechtlich offen)</span>
      </div>
    </>
  );
}

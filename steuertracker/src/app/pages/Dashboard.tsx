import { useMemo } from 'react';
import { eur } from '../format';
import { Icon } from '../icons';
import { eventDate } from '../selectors';
import { useStore } from '../store';
import { Notice, PageHead } from '../ui';

export function DashboardPage() {
  const { data, result, engineError } = useStore();
  const days = useMemo(() => new Set([...data.events.map(eventDate), ...data.expenses.map(x => x.date)]).size, [data]);
  if (engineError || !result) return <Notice kind="warn">Berechnung nicht möglich: {engineError}</Notice>;
  const open = result.categories.reduce((s, c) => s + c.openItems, 0);
  const pct = Math.min(100, Math.round((result.totalCents / result.employeeAllowanceCents) * 100));
  const warn = result.warnings.filter(w => w.severity === 'WARN');
  return (
    <>
      <PageHead title="Übersicht 2026" sub="Stand der dokumentierten Werbungskosten. Offene Punkte sind nicht enthalten." />
      <div className="kpis">
        <div className="card kpi"><div className="l">Werbungskosten bisher</div><div className="v">{eur(result.totalCents)}</div>
          <div className="bar" title={`${pct} % des Arbeitnehmer-Pauschbetrags`}><i style={{ width: `${pct}%` }} /></div>
          <div className="tiny muted" style={{ marginTop: 6 }}>{result.exceedsAllowance ? 'über' : `${pct} % von`} {eur(result.employeeAllowanceCents)} Arbeitnehmer-Pauschbetrag</div>
        </div>
        <div className="card kpi"><div className="l">Dokumentierte Tage</div><div className="v">{days}</div></div>
        <div className="card kpi"><div className="l">Offene Punkte</div><div className="v" style={{ color: open ? 'var(--warn)' : undefined }}>{open}</div></div>
        <div className="card kpi"><div className="l">Hinweise</div><div className="v">{warn.length}</div></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Kategorie</th><th className="r">Posten</th><th className="r">Offen</th><th className="r">Betrag</th></tr></thead>
          <tbody>
            {result.categories.map(c => (
              <tr key={c.category}>
                <td>{c.label}</td>
                <td className="r num muted">{c.items.length}</td>
                <td className="r num">{c.openItems ? <span className="badge warn">{c.openItems}</span> : <span className="muted">–</span>}</td>
                <td className="r num"><b>{eur(c.deductibleCents)}</b></td>
              </tr>
            ))}
            <tr><td><b>Gesamt</b></td><td /><td /><td className="r num"><b>{eur(result.totalCents)}</b></td></tr>
          </tbody>
        </table></div>
      </div>

      {warn.length > 0 && (
        <div className="card card-pad stack" style={{ marginTop: 16 }}>
          <h2>Hinweise</h2>
          {warn.slice(0, 12).map((w, i) => <Notice key={i} kind="warn">{w.message}</Notice>)}
          {warn.length > 12 && <p className="small muted">… und {warn.length - 12} weitere</p>}
        </div>
      )}
      <p className="small muted" style={{ marginTop: 16 }}><Icon name="info" width={14} style={{ verticalAlign: -2 }} /> Die Jahresauswertung mit Drill-down und der Excel-Export folgen in den nächsten Ausbaustufen.</p>
    </>
  );
}

export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <>
      <PageHead title={title} />
      <div className="card"><div className="empty"><h3>In Vorbereitung</h3><p>{text}</p>
        <p className="small">Bis dahin kannst du einzelne Ausgaben bereits in der Tagesansicht unter „Ausgabe“ erfassen.</p></div></div>
    </>
  );
}

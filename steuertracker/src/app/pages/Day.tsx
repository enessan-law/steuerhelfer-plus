import { useMemo, useState } from 'react';
import { addDays } from '../../domain/time';
import type { Expense, MealType, ProvidedMealEvent, TimelineEvent, TripEvent, WorkAtHomeEvent } from '../../domain/types';
import { detectThreeMonthCandidates } from '../../engine';
import type { LineItem } from '../../engine/result';
import { findRoute } from '../../engine/travel';
import { centsToInput, eur, newId, parseEuro } from '../format';
import { Icon, type IconName } from '../icons';
import { MEAL_LABEL, MODE_ICON, MODE_LABEL, RECEIPT_HINT, STATUS_TEXT, TRIP_DOC_HINT } from '../labels';
import { go } from '../router';
import { dayAggregates, eventsOn, expensesOn, locLabel, RULE_BY_ID, stationOn, TIMED_TYPES, warningsForDay } from '../selectors';
import { useStore } from '../store';
import { hhmmOf, longDate, dateOf } from '../timeutil';
import { Field, Notice, Seg } from '../ui';
import {
  applyReimb, CopyDay, EXPENSE_CATEGORY_LABEL, ExpenseEditor, HomeMarkerEditor, OvernightEditor, QuickEntry,
  reimbFor, StayEditor, TripEditor, type EditorState, type ReimbInput,
} from './DayEditors';

export function DayPage({ date }: { date: string }) {
  const { data, result, update } = useStore();
  const [editor, setEditor] = useState<EditorState | null>(null);
  const events = useMemo(() => eventsOn(data, date), [data, date]);
  const timed = events.filter(e => TIMED_TYPES.has(e.type));
  const expenses = expensesOn(data, date);
  const station = stationOn(data, date);
  const agg = useMemo(() => dayAggregates(result), [result]).get(date);

  const prev = date > '2026-01-01' ? addDays(date, -1) : null;
  const next = date < '2026-12-31' ? addDays(date, 1) : null;

  const lastLoc = [...timed].reverse().find(e => e.type === 'TRIP' || e.type === 'STAY');
  const lastLocationId = lastLoc?.type === 'TRIP' ? lastLoc.toLocationId : lastLoc?.type === 'STAY' ? lastLoc.locationId : 'home';
  const lastTime = [...timed].reverse().map(e => e.type === 'TRIP' ? (e.end ?? e.start) : e.type === 'STAY' ? e.end : (e as { at: string }).at)[0];
  const lastHhmm = lastTime && dateOf(lastTime) === date ? hhmmOf(lastTime) : undefined;

  const remove = async (e: TimelineEvent) => {
    if (!confirm('Eintrag löschen?')) return;
    await update(d => {
      d.events = d.events.filter(x => x.id !== e.id);
      d.reimbursements = d.reimbursements.filter(r => !('eventId' in r.target) || r.target.eventId !== e.id);
    });
  };
  const removeExpense = async (x: Expense) => {
    if (!confirm('Ausgabe löschen?')) return;
    await update(d => {
      d.expenses = d.expenses.filter(y => y.id !== x.id);
      d.reimbursements = d.reimbursements.filter(r => !(r.target.kind === 'EXPENSE' && r.target.expenseId === x.id));
    });
  };
  const clearDay = async () => {
    if (!confirm('Alle Einträge dieses Tages löschen (Ablauf, Mahlzeiten, Übernachtung, Ausgaben)?')) return;
    const ids = new Set(events.map(e => e.id));
    const xIds = new Set(expenses.map(x => x.id));
    await update(d => {
      d.events = d.events.filter(e => !ids.has(e.id));
      d.expenses = d.expenses.filter(x => !xIds.has(x.id));
      d.reimbursements = d.reimbursements.filter(r => {
        const t = r.target;
        if ('eventId' in t) return !ids.has(t.eventId);
        if (t.kind === 'EXPENSE') return !xIds.has(t.expenseId);
        if (t.kind === 'MEAL_ALLOWANCE') return t.date !== date;
        return true;
      });
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="day-nav">
            <button className="icon-btn" aria-label="Vorheriger Tag" disabled={!prev} onClick={() => prev && go(`tag/${prev}`)}><Icon name="chevLeft" /></button>
            <h1>{longDate(date)}</h1>
            <button className="icon-btn" aria-label="Nächster Tag" disabled={!next} onClick={() => next && go(`tag/${next}`)}><Icon name="chevRight" /></button>
          </div>
          <p className="muted" style={{ margin: '4px 0 0 40px' }}>
            {station ? <>{station.label}</> : <>Keine Station hinterlegt</>}
            {' · '}<a href={`#/kalender/${date.slice(0, 7)}`}>zurück zum Monat</a>
          </p>
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => setEditor({ kind: 'QUICK' })}><Icon name="bolt" width={16} />Schnellerfassung</button>
          <button className="btn" onClick={() => setEditor({ kind: 'COPY' })}><Icon name="copy" width={16} />Von anderem Tag</button>
          {(events.length > 0 || expenses.length > 0) && <button className="btn ghost danger" onClick={clearDay}>Tag leeren</button>}
        </div>
      </div>

      <div className="day-layout">
        <div className="stack">
          <section className="card card-pad" aria-labelledby="tl-h">
            <div className="row" style={{ marginBottom: 8 }}>
              <h2 id="tl-h">Tagesablauf</h2>
            </div>
            {timed.length === 0 ? (
              <div className="empty" style={{ padding: '22px 10px' }}>
                <h3>Noch kein Ablauf erfasst</h3>
                <p className="small">Am schnellsten über <b>Schnellerfassung</b> – oder einzelne Ereignisse unten hinzufügen.</p>
              </div>
            ) : (
              <div className="timeline">
                <div className="tl-line" />
                {timed.map(e => <TimelineRow key={e.id} e={e} onEdit={() => setEditor(editorFor(e))} onDelete={() => remove(e)} />)}
              </div>
            )}
            <div className="add-row" style={{ marginTop: 10 }}>
              <button className="btn" onClick={() => setEditor({ kind: 'LEAVE_HOME', defaultTime: '07:30' })}><Icon name="home" width={15} />Wohnung verlassen</button>
              <button className="btn" onClick={() => setEditor({ kind: 'TRIP', defaults: { fromLocationId: lastLocationId, startTime: lastHhmm } })}><Icon name="car" width={15} />Fahrt</button>
              <button className="btn" onClick={() => setEditor({ kind: 'STAY', defaults: { locationId: lastLocationId !== 'home' ? lastLocationId : undefined, startTime: lastHhmm } })}><Icon name="pin" width={15} />Aufenthalt</button>
              <button className="btn" onClick={() => setEditor({ kind: 'ARRIVE_HOME', defaultTime: lastHhmm })}><Icon name="home" width={15} />Wohnung erreicht</button>
            </div>
          </section>

          <WorkAtHomeCard date={date} events={events} />
          <MealsCard date={date} events={events} />

          <section className="card card-pad stack" aria-labelledby="ex-h">
            <div className="row"><h2 id="ex-h">Übernachtung & Ausgaben</h2><span className="spacer" />
              <button className="btn sm" onClick={() => setEditor({ kind: 'OVERNIGHT' })}><Icon name="bed" width={15} />Übernachtung</button>
              <button className="btn sm" onClick={() => setEditor({ kind: 'EXPENSE' })}><Icon name="receipt" width={15} />Ausgabe</button>
            </div>
            {events.filter(e => e.type === 'OVERNIGHT').length === 0 && expenses.length === 0 && (
              <p className="small muted" style={{ margin: 0 }}>z. B. Parkgebühr, Fachbuch, Kursgebühr oder Hotel bei auswärtiger Station.</p>
            )}
            <div className="extra-list">
              {events.filter(e => e.type === 'OVERNIGHT').map(e => e.type === 'OVERNIGHT' && (
                <div className="extra-item" key={e.id}>
                  <span className="tl-icon"><Icon name="bed" /></span>
                  <div style={{ flex: 1, minWidth: 0 }}><div><b>Übernachtung</b> · {locLabel(data, e.locationId)}</div><div className="small muted">{eur(e.costCents)} laut Rechnung</div></div>
                  <button className="icon-btn" aria-label="Bearbeiten" onClick={() => setEditor({ kind: 'OVERNIGHT', event: e })}><Icon name="edit" /></button>
                  <button className="icon-btn" aria-label="Löschen" onClick={() => remove(e)}><Icon name="trash" /></button>
                </div>
              ))}
              {expenses.map(x => (
                <div className="extra-item" key={x.id}>
                  <span className="tl-icon"><Icon name="receipt" /></span>
                  <div style={{ flex: 1, minWidth: 0 }}><div><b>{x.description}</b></div><div className="small muted">{EXPENSE_CATEGORY_LABEL[x.category]} · {eur(x.grossCents)}{x.businessSharePct !== 100 ? ` · ${x.businessSharePct} % beruflich` : ''}</div></div>
                  <button className="icon-btn" aria-label="Bearbeiten" onClick={() => setEditor({ kind: 'EXPENSE', expense: x })}><Icon name="edit" /></button>
                  <button className="icon-btn" aria-label="Löschen" onClick={() => removeExpense(x)}><Icon name="trash" /></button>
                </div>
              ))}
            </div>
          </section>
        </div>

        <DaySummary date={date} items={agg?.items ?? []} events={events} expenses={expenses} />
      </div>

      {editor && (editor.kind === 'LEAVE_HOME' || editor.kind === 'ARRIVE_HOME') && <HomeMarkerEditor state={editor} date={date} onClose={() => setEditor(null)} />}
      {editor?.kind === 'TRIP' && <TripEditor state={editor} date={date} onClose={() => setEditor(null)} />}
      {editor?.kind === 'STAY' && <StayEditor state={editor} date={date} onClose={() => setEditor(null)} />}
      {editor?.kind === 'OVERNIGHT' && <OvernightEditor state={editor} date={date} onClose={() => setEditor(null)} />}
      {editor?.kind === 'EXPENSE' && <ExpenseEditor state={editor} date={date} onClose={() => setEditor(null)} />}
      {editor?.kind === 'QUICK' && <QuickEntry date={date} onClose={() => setEditor(null)} />}
      {editor?.kind === 'COPY' && <CopyDay date={date} existingTimed={timed.length} onClose={() => setEditor(null)} />}
    </>
  );
}

function editorFor(e: TimelineEvent): EditorState {
  switch (e.type) {
    case 'LEAVE_HOME': case 'ARRIVE_HOME': return { kind: e.type, event: e };
    case 'TRIP': return { kind: 'TRIP', event: e };
    case 'STAY': return { kind: 'STAY', event: e };
    case 'OVERNIGHT': return { kind: 'OVERNIGHT', event: e };
    default: throw new Error('nicht editierbar');
  }
}

/* ---------- Timeline-Zeile ---------- */

function TimelineRow({ e, onEdit, onDelete }: { e: TimelineEvent; onEdit: () => void; onDelete: () => void }) {
  const { data } = useStore();
  let time: React.ReactNode, icon: IconName, iconCls = '', title: React.ReactNode, sub: React.ReactNode = null;
  switch (e.type) {
    case 'LEAVE_HOME':
      time = <b>{hhmmOf(e.at)}</b>; icon = 'home'; iconCls = 'home'; title = 'Wohnung verlassen'; break;
    case 'ARRIVE_HOME':
      time = <b>{hhmmOf(e.at)}</b>; icon = 'home'; iconCls = 'home'; title = 'Wohnung erreicht'; break;
    case 'STAY': {
      time = <><b>{hhmmOf(e.start)}</b><br />{hhmmOf(e.end)}{dateOf(e.end) !== dateOf(e.start) ? ' (+1)' : ''}</>;
      icon = 'pin'; iconCls = 'stay'; title = locLabel(data, e.locationId);
      const st = data.stations.find(s => s.id === e.stationId);
      sub = [st?.label, e.activity].filter(Boolean).join(' · ') || null;
      break;
    }
    case 'TRIP': {
      time = <><b>{hhmmOf(e.start)}</b>{e.end && <><br />{hhmmOf(e.end)}{dateOf(e.end) !== dateOf(e.start) ? ' (+1)' : ''}</>}</>;
      icon = MODE_ICON[e.mode];
      title = <>{locLabel(data, e.fromLocationId)} → {locLabel(data, e.toLocationId)}</>;
      sub = tripSub(e, data);
      break;
    }
    default: return null;
  }
  return (
    <div className="tl-item">
      <div className="tl-time">{time}</div>
      <div className={`tl-icon ${iconCls}`}><Icon name={icon} /></div>
      <div className="tl-body"><div className="t">{title}</div>{sub && <div className="s">{sub}</div>}</div>
      <div className="tl-actions">
        <button className="icon-btn" aria-label="Bearbeiten" onClick={onEdit}><Icon name="edit" /></button>
        <button className="icon-btn" aria-label="Löschen" onClick={onDelete}><Icon name="trash" /></button>
      </div>
    </div>
  );
}

function tripSub(e: TripEvent, data: ReturnType<typeof useStore>['data']): string {
  const parts: string[] = [MODE_LABEL[e.mode]];
  const r = findRoute(data.routes, e.fromLocationId, e.toLocationId);
  if (e.mode === 'CAR' || e.mode === 'MOTORBIKE') {
    const km = e.actualKmOverride ?? r?.manualKm ?? r?.routedKm;
    parts.push(km != null ? `${String(km).replace('.', ',')} km` : 'Entfernung fehlt');
  }
  if (e.costCents != null) parts.push(eur(e.costCents));
  return parts.join(' · ');
}

/* ---------- Arbeit in der Wohnung ---------- */

function WorkAtHomeCard({ date, events }: { date: string; events: TimelineEvent[] }) {
  const { data, update } = useStore();
  const ev = events.find((e): e is WorkAtHomeEvent => e.type === 'WORK_AT_HOME');
  const station = stationOn(data, date);
  const other = station?.otherWorkplaceAvailable ?? 'UNKNOWN';
  const set = async (on: boolean) => update(d => {
    d.events = d.events.filter(e => !(e.type === 'WORK_AT_HOME' && e.date === date));
    if (on) d.events.push({ id: newId(), type: 'WORK_AT_HOME', date });
  });
  const setPred = async (v: boolean) => update(d => {
    const e = d.events.find((x): x is WorkAtHomeEvent => x.type === 'WORK_AT_HOME' && x.date === date);
    if (e) e.predominantlyAtHome = v;
  });
  return (
    <section className="card card-pad stack" aria-labelledby="wah-h">
      <div className="row">
        <span className="tl-icon"><Icon name="work" /></span>
        <div style={{ flex: 1 }}><h2 id="wah-h">Arbeit in der Wohnung</h2><p className="small muted" style={{ margin: 0 }}>Grundlage der Tagespauschale – wird getrennt von den Reisekosten geprüft.</p></div>
        <Seg<'Y' | 'N'> value={ev ? 'Y' : 'N'} onChange={v => set(v === 'Y')} ariaLabel="Heute beruflich in der Wohnung tätig"
          options={[{ value: 'N', label: 'Nein' }, { value: 'Y', label: 'Ja, heute' }]} />
      </div>
      {ev && other === 'YES' && (
        <div className="field">
          <span>Hast du heute überwiegend in der Wohnung gearbeitet?</span>
          <Seg<'Y' | 'N' | 'U'> value={ev.predominantlyAtHome === true ? 'Y' : ev.predominantlyAtHome === false ? 'N' : 'U'}
            onChange={v => setPred(v === 'Y')}
            options={[{ value: 'Y', label: 'Ja' }, { value: 'N', label: 'Nein' }, { value: 'U', label: 'Noch offen' }]} />
          <small>In dieser Station steht dir ein anderer Arbeitsplatz zur Verfügung – dann ist die überwiegende Tätigkeit zu Hause Voraussetzung (§ 4 Abs. 5 S. 1 Nr. 6c S. 1 EStG).</small>
        </div>
      )}
      {ev && other === 'UNKNOWN' && (
        <Notice kind="warn">Für diese Berechnung fehlen Angaben: Lege {station ? <>bei der Station „{station.label}“</> : <>eine Station für diesen Zeitraum</>} fest, ob dir dauerhaft ein anderer Arbeitsplatz zur Verfügung steht (<a href="#/einstellungen/stationen">Einstellungen → Stationen</a>).</Notice>
      )}
    </section>
  );
}

/* ---------- Gestellte Mahlzeiten / Tagegeld ---------- */

function MealsCard({ date, events }: { date: string; events: TimelineEvent[] }) {
  const { data, update } = useStore();
  const meals = events.filter((e): e is ProvidedMealEvent => e.type === 'PROVIDED_MEAL');
  const [reimb, setReimb] = useState<ReimbInput>(() => reimbFor(data, { kind: 'MEAL_ALLOWANCE', date }));
  const [lastDate, setLastDate] = useState(date);
  if (lastDate !== date) { setLastDate(date); setReimb(reimbFor(data, { kind: 'MEAL_ALLOWANCE', date })); }

  const toggle = async (meal: MealType, on: boolean) => update(d => {
    d.events = d.events.filter(e => !(e.type === 'PROVIDED_MEAL' && e.date === date && e.meal === meal));
    if (on) d.events.push({ id: newId(), type: 'PROVIDED_MEAL', date, meal, providedBy: 'EMPLOYER_OR_ON_BEHALF' });
  });
  const patch = async (meal: MealType, p: Partial<ProvidedMealEvent>) => update(d => {
    const e = d.events.find((x): x is ProvidedMealEvent => x.type === 'PROVIDED_MEAL' && x.date === date && x.meal === meal);
    if (e) Object.assign(e, p);
  });
  const r = parseEuro(reimb.amount);
  return (
    <section className="card card-pad stack" aria-labelledby="meal-h">
      <div className="row">
        <span className="tl-icon"><Icon name="meal" /></span>
        <div style={{ flex: 1 }}><h2 id="meal-h">Gestellte Mahlzeiten</h2><p className="small muted" style={{ margin: 0 }}>Nur Mahlzeiten, die der Dienstherr (oder auf seine Veranlassung ein Dritter) gestellt hat. Selbst bezahltes Essen nicht eintragen.</p></div>
      </div>
      <div className="row">
        {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map(m => {
          const on = meals.some(x => x.meal === m);
          return <label key={m} className="check"><input type="checkbox" checked={on} onChange={e => toggle(m, e.target.checked)} />{MEAL_LABEL[m]}</label>;
        })}
      </div>
      {meals.map(m => (
        <div key={m.id} className="grid-2" style={{ alignItems: 'end' }}>
          <Field label={`${MEAL_LABEL[m.meal]}: gestellt durch`}>
            <select value={m.providedBy} onChange={e => patch(m.meal, { providedBy: e.target.value as ProvidedMealEvent['providedBy'] })}>
              <option value="EMPLOYER_OR_ON_BEHALF">Dienstherr / auf dessen Veranlassung</option>
              <option value="OTHER_THIRD_PARTY">Dritter ohne Veranlassung des Dienstherrn</option>
            </select>
          </Field>
          <Field label="Eigene Zuzahlung (€, optional)">
            <input type="text" inputMode="decimal" defaultValue={centsToInput(m.copaymentCents)} onBlur={e => {
              const c = parseEuro(e.target.value);
              if (c === undefined || !Number.isNaN(c)) void patch(m.meal, { copaymentCents: c });
            }} />
          </Field>
        </div>
      ))}
      <details className="sum-line" open={!!reimb.amount}>
        <summary className="small"><span className="lbl">Tagegeld / Verpflegungserstattung vom Dienstherrn erhalten?</span></summary>
        <div className="grid-2" style={{ alignItems: 'end', paddingBottom: 4 }}>
          <Field label="Betrag (€)" error={Number.isNaN(r) ? 'Ungültiger Betrag' : undefined}>
            <input type="text" inputMode="decimal" value={reimb.amount} onChange={e => setReimb({ ...reimb, amount: e.target.value })} />
          </Field>
          <div className="field">
            <span>Steuerfrei?</span>
            <Seg value={reimb.taxFree} onChange={v => setReimb({ ...reimb, taxFree: v })}
              options={[{ value: 'YES', label: 'Ja' }, { value: 'NO', label: 'Nein' }, { value: 'UNKNOWN', label: 'Unklar' }]} />
          </div>
        </div>
        <button className="btn sm" disabled={Number.isNaN(r)} onClick={() => update(d => applyReimb(d, { kind: 'MEAL_ALLOWANCE', date }, reimb, date))}>Erstattung speichern</button>
      </details>
    </section>
  );
}

/* ---------- Tageszusammenfassung ---------- */

function DaySummary({ date, items, events, expenses }: { date: string; items: LineItem[]; events: TimelineEvent[]; expenses: Expense[] }) {
  const { data, result, update } = useStore();
  const ok = items.filter(i => i.status === 'OK');
  const total = ok.reduce((s, i) => s + i.deductibleCents, 0);
  const open = items.filter(i => i.status !== 'OK');
  const ids = new Set<string>([...events.map(e => e.id), ...expenses.map(x => x.id)]);
  const stayLocs = new Set(events.filter(e => e.type === 'STAY').map(e => (e as { locationId: string }).locationId));
  stayLocs.forEach(l => ids.add(l));
  const warnings = warningsForDay(result, ids, date).filter(w => !['MANUAL_DISTANCE', 'BUSINESS_TRIP_DOCS', 'KEEP_RECEIPTS', 'THREE_MONTH_CANDIDATE'].includes(w.code));
  const trips = events.filter((e): e is TripEvent => e.type === 'TRIP');
  const dticketTrips = trips.filter(t => t.mode === 'DEUTSCHLANDTICKET');
  const hasReceiptItems = expenses.length > 0 || events.some(e => e.type === 'OVERNIGHT');

  const candidates = useMemo(() => detectThreeMonthCandidates(data).candidates.filter(c => stayLocs.has(c.locationId)), [data, date]); // eslint-disable-line
  const confirmed = data.assumptions.threeMonthExpiries.filter(x => stayLocs.has(x.locationId));

  return (
    <aside className="card card-pad summary" aria-label="Steuerliche Auswertung des Tages">
      <div className="sum-total">
        <div><h2>Auswertung</h2><span className="small muted">berechnet aus dem Tagesablauf</span></div>
        <span className="v">{eur(total)}</span>
      </div>

      {items.length === 0 && dticketTrips.length === 0 && (
        <p className="small muted">Noch keine steuerlich relevanten Einträge.</p>
      )}

      {items.map(i => <SummaryLine key={i.id} item={i} />)}

      {dticketTrips.length > 0 && (
        <p className="small muted" style={{ marginTop: 10 }}>{dticketTrips.length} Fahrt(en) mit Deutschlandticket – wird monatlich abgerechnet (Vergleich Ticketpreis ↔ Einzelfahrpreise).</p>
      )}

      {open.length > 0 && (
        <div style={{ marginTop: 12 }}><Notice kind="warn"><p><b>{open.length} offene{open.length > 1 ? '' : 'r'} Punkt{open.length > 1 ? 'e' : ''}.</b> Nicht in der Summe enthalten, bis die fehlenden Angaben ergänzt sind.</p></Notice></div>
      )}
      {warnings.map((w, i) => <div key={i} style={{ marginTop: 8 }}><Notice kind={w.severity === 'WARN' ? 'warn' : 'info'}>{w.message}</Notice></div>)}

      {candidates.map(c => {
        const done = data.assumptions.threeMonthExpiries.find(x => x.locationId === c.locationId);
        if (done) return null;
        return (
          <div key={c.locationId} style={{ marginTop: 8 }}>
            <Notice kind="warn">
              <p>⚠️ Für „{locLabel(data, c.locationId)}“ kann die Dreimonatsfrist für Verpflegungsmehraufwendungen relevant sein. Bitte prüfe die Voraussetzungen.</p>
              <p className="small" style={{ marginTop: 4 }}>Regelmäßige Tätigkeit (mind. 3 Tage/Woche) seit {fmt(c.runStart)} · mögliches Fristende {fmt(c.potentialExpiry)}. Bis zu deiner Bestätigung wird nicht gekürzt.</p>
              <button className="btn sm" style={{ marginTop: 6 }} onClick={() => {
                if (!confirm(`Fristablauf für „${locLabel(data, c.locationId)}“ ab ${fmt(c.potentialExpiry)} bestätigen? Danach wird die Tätigkeitszeit an diesem Ort nicht mehr für die Verpflegungspauschale berücksichtigt.`)) return;
                void update(d => { d.assumptions.threeMonthExpiries.push({ locationId: c.locationId, expiredFrom: c.potentialExpiry, confirmedByUser: true }); });
              }}>Fristablauf bestätigen</button>
            </Notice>
          </div>
        );
      })}
      {confirmed.map(x => (
        <div key={x.locationId} style={{ marginTop: 8 }}>
          <Notice kind="neutral">
            <p>Dreimonatsfrist für „{locLabel(data, x.locationId)}“ als abgelaufen bestätigt ab {fmt(x.expiredFrom)}.</p>
            <button className="btn sm ghost" onClick={() => update(d => { d.assumptions.threeMonthExpiries = d.assumptions.threeMonthExpiries.filter(y => y.locationId !== x.locationId); })}>Bestätigung aufheben</button>
          </Notice>
        </div>
      ))}

      {trips.length > 0 && <div style={{ marginTop: 10 }}><Notice kind="neutral">{TRIP_DOC_HINT}</Notice></div>}
      {hasReceiptItems && <div style={{ marginTop: 8 }}><Notice kind="neutral">{RECEIPT_HINT}</Notice></div>}
    </aside>
  );
}

function SummaryLine({ item }: { item: LineItem }) {
  const rules = item.ruleIds.map(id => RULE_BY_ID[id]).filter(Boolean);
  return (
    <details className="sum-line">
      <summary>
        <Icon name="chevRight" className="chev" />
        <span className="lbl">{summaryLabel(item)}<small>{rules[0]?.legalBasis}</small></span>
        {item.status === 'OK'
          ? <span className="v">{eur(item.deductibleCents)}</span>
          : <span className="badge warn">{STATUS_TEXT[item.status]}</span>}
      </summary>
      <div className="trace">
        <ol>{item.trace.map((t, i) => <li key={i}>{t}</li>)}</ol>
        {item.reimbursedCents > 0 && <p style={{ margin: '6px 0 0' }}>Aufwand {eur(item.grossCents)} − Erstattung {eur(item.reimbursedCents)} = <b>{eur(item.deductibleCents)}</b></p>}
        {rules.map(r => (
          <div key={r!.ruleId} className="legal">
            <b>{r!.legalBasis}</b> · {r!.shortTitle}<br />
            <span className="tiny">gültig {fmt(r!.validFrom)}–{fmt(r!.validUntil)}{r!.status === 'PRACTICE' ? ' · Praxisauffassung, keine ausdrückliche Norm' : r!.status === 'USER_DECISION' ? ' · vom Nutzer festgelegte Rechtsauffassung' : ''}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

function summaryLabel(i: LineItem): string {
  switch (i.category) {
    case 'MEALS': return 'Verpflegungspauschale';
    case 'HOME_OFFICE': return 'Tagespauschale (Arbeit in der Wohnung)';
    case 'ACCOMMODATION': return i.label;
    default: return i.label;
  }
}

const fmt = (d: string) => d.split('-').reverse().join('.');

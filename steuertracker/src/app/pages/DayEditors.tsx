/**
 * Eingabedialoge der Tageserfassung. Speichern nur Tatsachen – keine berechneten Beträge.
 */
import { useMemo, useState } from 'react';
import { addDays } from '../../domain/time';
import type {
  BusinessTripStatus, Expense, ExpenseCategory, OvernightEvent, Reimbursement, ReimbursementTarget,
  RouteEntry, StayEvent, TaxYearData, TimelineEvent, TransportMode, TriState, TripEvent,
} from '../../domain/types';
import { findRoute } from '../../engine/travel';
import { centsToInput, eur, kmToInput, newId, parseEuro, parseKm } from '../format';
import { MODE_LABEL, MODES_WITH_COST, MODES_WITH_KM, RECEIPT_HINT, TRIP_DOC_HINT, TRIP_STATUS_LABEL } from '../labels';
import { stationOn } from '../selectors';
import { useStore } from '../store';
import { dateOf, hhmmOf, toBerlinIso } from '../timeutil';
import { Field, Modal, Notice, Seg } from '../ui';
import { LocationDialog } from './Settings';

/* ---------- Gemeinsame Helfer ---------- */

export type EditorState =
  | { kind: 'LEAVE_HOME' | 'ARRIVE_HOME'; event?: TimelineEvent; defaultTime?: string }
  | { kind: 'TRIP'; event?: TripEvent; defaults?: Partial<TripEvent> & { startTime?: string } }
  | { kind: 'STAY'; event?: StayEvent; defaults?: { locationId?: string; startTime?: string } }
  | { kind: 'OVERNIGHT'; event?: OvernightEvent }
  | { kind: 'EXPENSE'; expense?: Expense }
  | { kind: 'QUICK' }
  | { kind: 'COPY' };

const ACTIVITY_SUGGESTIONS = [
  'Stationsarbeit', 'Sitzungsdienst', 'Sitzungsvertretung', 'Arbeitsgemeinschaft', 'Einführungslehrgang',
  'Klausurenkurs', 'Probeexamen', 'Besprechung mit Ausbilder', 'Mandantentermin', 'Aktenstudium', 'Bibliothek',
];

function timeValid(t: string) { return /^\d{2}:\d{2}$/.test(t); }

/** Zeitpunkt aus Tag + Uhrzeit (+ ggf. Folgetag). */
function instant(date: string, time: string, nextDay = false) {
  return toBerlinIso(nextDay ? addDays(date, 1) : date, time);
}

function TimeInput({ label, value, onChange, nextDay, onNextDay, allowNextDay, error }: {
  label: string; value: string; onChange: (v: string) => void; nextDay?: boolean; onNextDay?: (v: boolean) => void; allowNextDay?: boolean; error?: string;
}) {
  return (
    <Field label={label} error={error}>
      <input type="time" value={value} onChange={e => onChange(e.target.value)} />
      {allowNextDay && (
        <label className="check tiny" style={{ marginTop: 4 }}>
          <input type="checkbox" checked={!!nextDay} onChange={e => onNextDay?.(e.target.checked)} /> am Folgetag (nach Mitternacht)
        </label>
      )}
    </Field>
  );
}

function LocationSelect({ value, onChange, includeHome = true, label }: { value: string; onChange: (id: string) => void; includeHome?: boolean; label: string }) {
  const { data } = useStore();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Field label={label}>
        <select value={value} onChange={e => e.target.value === '__new' ? setCreating(true) : onChange(e.target.value)}>
          <option value="" disabled>Bitte wählen …</option>
          {data.locations.filter(l => includeHome || l.id !== 'home').map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
          <option value="__new">+ Neuen Ort anlegen …</option>
        </select>
      </Field>
      <LocationDialog value={creating ? { id: '', label: '', kind: 'OTHER', country: 'DE' } : null} onClose={() => setCreating(false)} onSaved={id => onChange(id)} />
    </>
  );
}

/** Erstattung des Dienstherrn zu einem Vorgang. */
export interface ReimbInput { amount: string; taxFree: TriState }

export function reimbFor(data: TaxYearData, target: ReimbursementTarget): ReimbInput {
  const r = data.reimbursements.find(x => JSON.stringify(x.target) === JSON.stringify(target));
  return { amount: centsToInput(r?.amountCents), taxFree: r?.taxFree ?? 'YES' };
}

export function applyReimb(d: TaxYearData, target: ReimbursementTarget, input: ReimbInput, date: string) {
  const key = JSON.stringify(target);
  d.reimbursements = d.reimbursements.filter(x => JSON.stringify(x.target) !== key);
  const c = parseEuro(input.amount);
  if (c && !Number.isNaN(c) && c > 0) {
    const r: Reimbursement = { id: newId(), payer: 'DIENSTHERR', type: 'TRAVEL_BAYRKG', date, amountCents: c, taxFree: input.taxFree, target };
    d.reimbursements.push(r);
  }
}

function ReimbFields({ value, onChange }: { value: ReimbInput; onChange: (v: ReimbInput) => void }) {
  const c = parseEuro(value.amount);
  return (
    <details className="sum-line" open={!!value.amount}>
      <summary className="small"><span className="lbl">Erstattung durch den Dienstherrn</span></summary>
      <div className="grid-2" style={{ paddingBottom: 6 }}>
        <Field label="Erstatteter Betrag (€)" error={Number.isNaN(c) ? 'Ungültiger Betrag' : undefined}>
          <input type="text" inputMode="decimal" value={value.amount} onChange={e => onChange({ ...value, amount: e.target.value })} placeholder="0,00" />
        </Field>
        <div className="field">
          <span>Steuerfrei erstattet?</span>
          <Seg<TriState> value={value.taxFree} onChange={v => onChange({ ...value, taxFree: v })}
            options={[{ value: 'YES', label: 'Ja' }, { value: 'NO', label: 'Nein' }, { value: 'UNKNOWN', label: 'Unklar' }]} />
          <small>Steuerfreie Erstattungen mindern die Werbungskosten.</small>
        </div>
      </div>
    </details>
  );
}

const reimbInvalid = (r: ReimbInput) => Number.isNaN(parseEuro(r.amount));

/* ---------- Wohnung verlassen / erreicht ---------- */

export function HomeMarkerEditor({ state, date, onClose }: { state: Extract<EditorState, { kind: 'LEAVE_HOME' | 'ARRIVE_HOME' }>; date: string; onClose: () => void }) {
  const { update } = useStore();
  const ev = state.event as ({ at: string } & TimelineEvent) | undefined;
  const [time, setTime] = useState(ev ? hhmmOf(ev.at) : state.defaultTime ?? (state.kind === 'LEAVE_HOME' ? '07:30' : '18:00'));
  const title = state.kind === 'LEAVE_HOME' ? 'Wohnung verlassen' : 'Wohnung erreicht';
  return (
    <Modal open title={title} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={!timeValid(time)} onClick={async () => {
        await update(d => {
          const at = instant(date, time);
          const next = { id: ev?.id ?? newId(), type: state.kind, at } as TimelineEvent;
          const i = d.events.findIndex(x => x.id === next.id);
          if (i >= 0) d.events[i] = next; else d.events.push(next);
        });
        onClose();
      }}>Speichern</button></>}>
      <TimeInput label="Uhrzeit" value={time} onChange={setTime} />
      <p className="small muted" style={{ margin: 0 }}>
        {state.kind === 'LEAVE_HOME'
          ? 'Beginn der Abwesenheit von der Wohnung – maßgeblich für die Verpflegungspauschale.'
          : 'Ende der Abwesenheit. Kommst du erst nach Mitternacht oder nach einer Übernachtung zurück, trage „Wohnung erreicht“ am Rückkehrtag ein.'}
      </p>
    </Modal>
  );
}

/* ---------- Fahrt ---------- */

export function TripEditor({ state, date, onClose }: { state: Extract<EditorState, { kind: 'TRIP' }>; date: string; onClose: () => void }) {
  const { data, update } = useStore();
  const ev = state.event;
  const def = state.defaults ?? {};
  const [from, setFrom] = useState(ev?.fromLocationId ?? def.fromLocationId ?? 'home');
  const [to, setTo] = useState(ev?.toLocationId ?? def.toLocationId ?? '');
  const [mode, setMode] = useState<TransportMode>(ev?.mode ?? def.mode ?? 'CAR');
  const [vehicleId, setVehicleId] = useState(ev?.vehicleId ?? data.vehicles[0]?.id ?? '');
  const [start, setStart] = useState(ev ? hhmmOf(ev.start) : def.startTime ?? '07:30');
  const [end, setEnd] = useState(ev?.end ? hhmmOf(ev.end) : '');
  const [endNext, setEndNext] = useState(ev?.end ? dateOf(ev.end) !== date : false);
  const [cost, setCost] = useState(centsToInput(ev?.costCents));
  const [status, setStatus] = useState<BusinessTripStatus>(ev?.businessTripStatus ?? 'UNKNOWN');
  const [kmOverride, setKmOverride] = useState(kmToInput(ev?.actualKmOverride));
  const [reimb, setReimb] = useState<ReimbInput>(ev ? reimbFor(data, { kind: 'TRIP', eventId: ev.id }) : { amount: '', taxFree: 'YES' });

  const route = from && to ? findRoute(data.routes, from, to) : undefined;
  const needsKm = MODES_WITH_KM.includes(mode) && !route?.manualKm && !route?.routedKm;
  const needsFare = mode === 'DEUTSCHLANDTICKET' && route?.singleFareCents == null;
  const [newKm, setNewKm] = useState('');
  const [newFare, setNewFare] = useState('');

  const costVal = parseEuro(cost);
  const kmVal = parseKm(newKm);
  const fareVal = parseEuro(newFare);
  const overrideVal = parseKm(kmOverride);
  const vehicles = data.vehicles.filter(v => (mode === 'CAR' ? v.kind === 'CAR' : v.kind !== 'CAR'));

  const errors: string[] = [];
  if (!to) errors.push('Ziel fehlt');
  if (from === to && from) errors.push('Start und Ziel sind identisch');
  if (!timeValid(start)) errors.push('Abfahrtszeit fehlt');
  if (end && timeValid(end) && !endNext && end < start) errors.push('Ankunft liegt vor der Abfahrt');
  if (Number.isNaN(costVal) || Number.isNaN(kmVal) || Number.isNaN(fareVal) || Number.isNaN(overrideVal) || reimbInvalid(reimb)) errors.push('Ungültige Zahl');

  const save = async () => {
    await update(d => {
      const id = ev?.id ?? newId();
      const t: TripEvent = {
        id, type: 'TRIP', start: instant(date, start),
        end: end && timeValid(end) ? instant(date, end, endNext) : undefined,
        fromLocationId: from, toLocationId: to, mode,
        vehicleId: MODES_WITH_KM.includes(mode) ? vehicleId || undefined : undefined,
        costCents: MODES_WITH_COST.includes(mode) && costVal != null && !Number.isNaN(costVal) ? costVal : undefined,
        actualKmOverride: MODES_WITH_KM.includes(mode) && overrideVal != null && !Number.isNaN(overrideVal) ? overrideVal : undefined,
        businessTripStatus: status,
      };
      const i = d.events.findIndex(x => x.id === id);
      if (i >= 0) d.events[i] = t; else d.events.push(t);
      // Fehlende Strecke direkt anlegen/ergänzen
      if ((needsKm && kmVal != null && !Number.isNaN(kmVal)) || (needsFare && fareVal != null && !Number.isNaN(fareVal))) {
        const existing = findRoute(d.routes, from, to);
        if (existing) {
          if (needsKm && kmVal != null) { existing.manualKm = kmVal; existing.source = 'MANUAL'; }
          if (needsFare && fareVal != null) existing.singleFareCents = fareVal;
        } else {
          const r: RouteEntry = { fromLocationId: from, toLocationId: to, source: 'MANUAL' };
          if (kmVal != null && !Number.isNaN(kmVal)) r.manualKm = kmVal;
          if (fareVal != null && !Number.isNaN(fareVal)) r.singleFareCents = fareVal;
          d.routes.push(r);
        }
      }
      applyReimb(d, { kind: 'TRIP', eventId: id }, reimb, date);
    });
    onClose();
  };

  return (
    <Modal open wide title={ev ? 'Fahrt bearbeiten' : 'Fahrt hinzufügen'} onClose={onClose}
      footer={<><span className="small muted" style={{ marginRight: 'auto' }}>{errors[0] ?? ''}</span><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={errors.length > 0} onClick={save}>Speichern</button></>}>
      <div className="grid-2">
        <LocationSelect label="Von" value={from} onChange={setFrom} />
        <LocationSelect label="Nach" value={to} onChange={setTo} />
      </div>
      <div className="grid-2">
        <TimeInput label="Abfahrt" value={start} onChange={setStart} />
        <TimeInput label="Ankunft (optional)" value={end} onChange={setEnd} allowNextDay nextDay={endNext} onNextDay={setEndNext} />
      </div>
      <Field label="Verkehrsmittel">
        <select value={mode} onChange={e => setMode(e.target.value as TransportMode)}>
          {Object.entries(MODE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>

      {MODES_WITH_KM.includes(mode) && (
        <>
          {vehicles.length > 0 ? (
            <Field label="Fahrzeug">
              <select value={vehicleId} onChange={e => setVehicleId(e.target.value)}>
                {vehicles.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </Field>
          ) : <Notice kind="neutral">Kein passendes Fahrzeug angelegt. Berechnet wird mit dem Satz für {mode === 'CAR' ? 'Kraftwagen' : 'andere motorbetriebene Fahrzeuge'}. Fahrzeuge verwaltest du unter <a href="#/einstellungen/fahrzeuge">Einstellungen → Fahrzeuge</a>.</Notice>}
          {needsKm ? (
            <Field label="Entfernung dieser Strecke (km)" hint="Wird als Strecke gespeichert und künftig automatisch verwendet (gekennzeichnet als manuell)." error={Number.isNaN(kmVal) ? 'Bitte Zahl eingeben' : undefined}>
              <input type="text" inputMode="decimal" value={newKm} onChange={e => setNewKm(e.target.value)} placeholder="z. B. 14,6" />
            </Field>
          ) : (
            <div className="grid-2">
              <div className="field"><span>Hinterlegte Entfernung</span><div className="small">{route?.manualKm ?? route?.routedKm} km {route?.manualKm != null && <span className="badge info">Manuell angepasste Entfernung</span>}</div></div>
              <Field label="Abweichend gefahrene km (optional)" hint="Nur bei Umweg/Umleitung an diesem Tag." error={Number.isNaN(overrideVal) ? 'Bitte Zahl eingeben' : undefined}>
                <input type="text" inputMode="decimal" value={kmOverride} onChange={e => setKmOverride(e.target.value)} />
              </Field>
            </div>
          )}
        </>
      )}

      {MODES_WITH_COST.includes(mode) && (
        <Field label={mode === 'BICYCLE' ? 'Tatsächliche Kosten (optional)' : 'Tatsächliche Kosten dieser Fahrt (€)'}
          hint={mode === 'BICYCLE' ? 'Für Fahrräder gibt es keinen pauschalen Kilometersatz.' : 'Ticketpreis, Taxirechnung usw.'}
          error={Number.isNaN(costVal) ? 'Ungültiger Betrag' : undefined}>
          <input type="text" inputMode="decimal" value={cost} onChange={e => setCost(e.target.value)} placeholder="z. B. 4,10" />
        </Field>
      )}

      {mode === 'DEUTSCHLANDTICKET' && (
        <>
          {!data.deutschlandticket.some(t => t.month === date.slice(0, 7)) && (
            <Notice kind="warn">Für {date.slice(0, 7)} ist kein Deutschlandticket hinterlegt. Monat unter <a href="#/einstellungen/deutschlandticket">Einstellungen → Deutschlandticket</a> aktivieren.</Notice>
          )}
          {needsFare ? (
            <Field label="Einzelfahrpreis dieser Strecke ohne Ticket (€)" hint="Nötig für den monatlichen Amortisationsvergleich. Wird bei der Strecke gespeichert." error={Number.isNaN(fareVal) ? 'Ungültiger Betrag' : undefined}>
              <input type="text" inputMode="decimal" value={newFare} onChange={e => setNewFare(e.target.value)} placeholder="z. B. 4,10" />
            </Field>
          ) : <p className="small muted" style={{ margin: 0 }}>Einzelfahrpreis dieser Strecke: {eur(route!.singleFareCents!)}. Das Ticket wird monatlich abgerechnet.</p>}
        </>
      )}

      <div className="field">
        <span>Dienstreise</span>
        <select value={status} onChange={e => setStatus(e.target.value as BusinessTripStatus)}>
          {Object.entries(TRIP_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <Notice kind="neutral">{TRIP_DOC_HINT}</Notice>
      <ReimbFields value={reimb} onChange={setReimb} />
    </Modal>
  );
}

/* ---------- Aufenthalt ---------- */

export function StayEditor({ state, date, onClose }: { state: Extract<EditorState, { kind: 'STAY' }>; date: string; onClose: () => void }) {
  const { data, update } = useStore();
  const ev = state.event;
  const [loc, setLoc] = useState(ev?.locationId ?? state.defaults?.locationId ?? '');
  const [stationId, setStationId] = useState(ev?.stationId ?? stationOn(data, date)?.id ?? '');
  const [activity, setActivity] = useState(ev?.activity ?? '');
  const [start, setStart] = useState(ev ? hhmmOf(ev.start) : state.defaults?.startTime ?? '08:00');
  const [end, setEnd] = useState(ev ? hhmmOf(ev.end) : '16:00');
  const [endNext, setEndNext] = useState(ev ? dateOf(ev.end) !== date : false);
  const bad = !loc || !timeValid(start) || !timeValid(end) || (!endNext && end <= start);
  return (
    <Modal open title={ev ? 'Aufenthalt bearbeiten' : 'Aufenthalt / Tätigkeit'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={bad} onClick={async () => {
        await update(d => {
          const s: StayEvent = {
            id: ev?.id ?? newId(), type: 'STAY', locationId: loc, stationId: stationId || undefined,
            activity: activity.trim(), start: instant(date, start), end: instant(date, end, endNext),
          };
          const i = d.events.findIndex(x => x.id === s.id);
          if (i >= 0) d.events[i] = s; else d.events.push(s);
        });
        onClose();
      }}>Speichern</button></>}>
      <LocationSelect label="Ort" value={loc} onChange={setLoc} includeHome={false} />
      <div className="grid-2">
        <Field label="Station">
          <select value={stationId} onChange={e => setStationId(e.target.value)}>
            <option value="">— keine —</option>
            {data.stations.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Tätigkeit">
          <input type="text" list="activity-suggestions" value={activity} onChange={e => setActivity(e.target.value)} placeholder="z. B. Sitzungsvertretung" />
          <datalist id="activity-suggestions">{ACTIVITY_SUGGESTIONS.map(a => <option key={a} value={a} />)}</datalist>
        </Field>
      </div>
      <div className="grid-2">
        <TimeInput label="Beginn" value={start} onChange={setStart} />
        <TimeInput label="Ende" value={end} onChange={setEnd} allowNextDay nextDay={endNext} onNextDay={setEndNext}
          error={!endNext && timeValid(end) && timeValid(start) && end <= start ? 'Ende muss nach dem Beginn liegen' : undefined} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>Aufenthalte werden für die Prüfung der Dreimonatsfrist ausgewertet (Tätigkeitstage je Ort und Woche).</p>
    </Modal>
  );
}

/* ---------- Übernachtung ---------- */

export function OvernightEditor({ state, date, onClose }: { state: Extract<EditorState, { kind: 'OVERNIGHT' }>; date: string; onClose: () => void }) {
  const { data, update } = useStore();
  const ev = state.event;
  const [loc, setLoc] = useState(ev?.locationId ?? '');
  const [acc, setAcc] = useState<OvernightEvent['accommodation']>(ev?.accommodation ?? 'HOTEL');
  const [cost, setCost] = useState(centsToInput(ev?.costCents));
  const [breakfast, setBreakfast] = useState<OvernightEvent['breakfast']>(ev?.breakfast ?? 'NOT_INCLUDED');
  const [bPrice, setBPrice] = useState(centsToInput(ev?.breakfastPriceCents));
  const [lunch, setLunch] = useState(ev?.otherMealsIncludedUnknownPrice?.includes('LUNCH') ?? false);
  const [dinner, setDinner] = useState(ev?.otherMealsIncludedUnknownPrice?.includes('DINNER') ?? false);
  const [receipt, setReceipt] = useState(ev?.receipt ?? true);
  const [reimb, setReimb] = useState<ReimbInput>(ev ? reimbFor(data, { kind: 'OVERNIGHT', eventId: ev.id }) : { amount: '', taxFree: 'YES' });
  const c = parseEuro(cost);
  const bp = parseEuro(bPrice);
  const bad = !loc || (acc !== 'PRIVATE' && (c == null)) || Number.isNaN(c) || Number.isNaN(bp) || (breakfast === 'INCLUDED_PRICE_KNOWN' && bp == null) || reimbInvalid(reimb);
  return (
    <Modal open wide title={ev ? 'Übernachtung bearbeiten' : 'Übernachtung'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={bad} onClick={async () => {
        await update(d => {
          const o: OvernightEvent = {
            id: ev?.id ?? newId(), type: 'OVERNIGHT', night: date, locationId: loc, accommodation: acc,
            costCents: c ?? 0, breakfast, breakfastPriceCents: breakfast === 'INCLUDED_PRICE_KNOWN' ? bp : undefined,
            otherMealsIncludedUnknownPrice: [...(lunch ? ['LUNCH' as const] : []), ...(dinner ? ['DINNER' as const] : [])],
            receipt,
          };
          const i = d.events.findIndex(x => x.id === o.id);
          if (i >= 0) d.events[i] = o; else d.events.push(o);
          applyReimb(d, { kind: 'OVERNIGHT', eventId: o.id }, reimb, date);
        });
        onClose();
      }}>Speichern</button></>}>
      <p className="small muted" style={{ margin: 0 }}>Nacht vom {date.split('-').reverse().join('.')} auf den Folgetag. Für die Verpflegungspauschale zählt die mehrtägige Abwesenheit von „Wohnung verlassen“ bis „Wohnung erreicht“.</p>
      <div className="grid-2">
        <LocationSelect label="Ort der Unterkunft" value={loc} onChange={setLoc} includeHome={false} />
        <Field label="Unterkunft">
          <select value={acc} onChange={e => setAcc(e.target.value as OvernightEvent['accommodation'])}>
            <option value="HOTEL">Hotel</option><option value="HOLIDAY_FLAT">Ferienwohnung</option>
            <option value="OTHER_PAID">Sonstige entgeltliche Unterkunft</option><option value="PRIVATE">Private Übernachtung</option>
          </select>
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Kosten laut Rechnung (€)" error={Number.isNaN(c) ? 'Ungültiger Betrag' : undefined}>
          <input type="text" inputMode="decimal" value={cost} onChange={e => setCost(e.target.value)} placeholder={acc === 'PRIVATE' ? '0,00' : 'z. B. 89,00'} />
        </Field>
        <Field label="Frühstück">
          <select value={breakfast} onChange={e => setBreakfast(e.target.value as OvernightEvent['breakfast'])}>
            <option value="NOT_INCLUDED">nicht enthalten</option>
            <option value="INCLUDED_PRICE_KNOWN">enthalten, Preis auf Rechnung ausgewiesen</option>
            <option value="INCLUDED_PRICE_UNKNOWN">enthalten, nur Gesamtpreis</option>
          </select>
        </Field>
      </div>
      {breakfast === 'INCLUDED_PRICE_KNOWN' && (
        <Field label="Ausgewiesener Frühstückspreis (€)" error={Number.isNaN(bp) ? 'Ungültiger Betrag' : undefined}>
          <input type="text" inputMode="decimal" value={bPrice} onChange={e => setBPrice(e.target.value)} />
        </Field>
      )}
      <div className="field">
        <span>Weitere Mahlzeiten im Gesamtpreis enthalten (ohne ausgewiesenen Preis)</span>
        <div className="row">
          <label className="check"><input type="checkbox" checked={lunch} onChange={e => setLunch(e.target.checked)} />Mittagessen</label>
          <label className="check"><input type="checkbox" checked={dinner} onChange={e => setDinner(e.target.checked)} />Abendessen</label>
        </div>
      </div>
      <label className="check"><input type="checkbox" checked={receipt} onChange={e => setReceipt(e.target.checked)} />Rechnung/Beleg vorhanden</label>
      <Notice kind="neutral">{RECEIPT_HINT}</Notice>
      <ReimbFields value={reimb} onChange={setReimb} />
    </Modal>
  );
}

/* ---------- Ausgabe ---------- */

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  TRAVEL_INCIDENTAL: 'Reisenebenkosten (Parken, Maut …)',
  TRAINING: 'Fortbildung (Kurs, Repetitorium …)',
  LITERATURE: 'Fachliteratur',
  WORK_EQUIPMENT_SMALL: 'Arbeitsmittel / Büromaterial',
  PROFESSIONAL_ASSOC: 'Berufsverband',
  APPLICATION: 'Bewerbung',
  TAX_ADVICE: 'Steuerberatung',
  OTHER: 'Sonstige berufliche Ausgabe',
};

export function ExpenseEditor({ state, date, onClose }: { state: Extract<EditorState, { kind: 'EXPENSE' }>; date: string; onClose: () => void }) {
  const { data, update } = useStore();
  const x = state.expense;
  const [category, setCategory] = useState<ExpenseCategory>(x?.category ?? 'TRAVEL_INCIDENTAL');
  const [description, setDescription] = useState(x?.description ?? '');
  const [amount, setAmount] = useState(centsToInput(x?.grossCents));
  const [reason, setReason] = useState(x?.businessReason ?? '');
  const [share, setShare] = useState(String(x?.businessSharePct ?? 100));
  const [receipt, setReceipt] = useState(x?.receipt ?? true);
  const [reimb, setReimb] = useState<ReimbInput>(x ? reimbFor(data, { kind: 'EXPENSE', expenseId: x.id }) : { amount: '', taxFree: 'YES' });
  const a = parseEuro(amount);
  const s = Number(share);
  const bad = !description.trim() || a == null || Number.isNaN(a) || !(s >= 0 && s <= 100) || reimbInvalid(reimb);
  return (
    <Modal open wide title={x ? 'Ausgabe bearbeiten' : 'Berufliche Ausgabe'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={bad} onClick={async () => {
        await update(d => {
          const e: Expense = {
            id: x?.id ?? newId(), date, category, description: description.trim(), grossCents: a!,
            businessReason: reason.trim(), businessSharePct: s, receipt, linkedEventIds: x?.linkedEventIds,
          };
          const i = d.expenses.findIndex(y => y.id === e.id);
          if (i >= 0) d.expenses[i] = e; else d.expenses.push(e);
          applyReimb(d, { kind: 'EXPENSE', expenseId: e.id }, reimb, date);
        });
        onClose();
      }}>Speichern</button></>}>
      <div className="grid-2">
        <Field label="Art">
          <select value={category} onChange={e => setCategory(e.target.value as ExpenseCategory)}>
            {Object.entries(EXPENSE_CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Betrag (€)" error={Number.isNaN(a) ? 'Ungültiger Betrag' : undefined}>
          <input type="text" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="z. B. 8,00" />
        </Field>
      </div>
      <Field label="Bezeichnung"><input type="text" value={description} onChange={e => setDescription(e.target.value)} placeholder="z. B. Parkgebühr LG München I" /></Field>
      <Field label="Beruflicher Zusammenhang" hint="Die berufliche Veranlassung musst du nachweisen können.">
        <input type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder="z. B. Parken während Sitzungsdienst" />
      </Field>
      <div className="grid-2">
        <Field label="Beruflicher Anteil (%)" error={!(s >= 0 && s <= 100) ? '0 bis 100' : undefined}>
          <input type="number" min={0} max={100} value={share} onChange={e => setShare(e.target.value)} />
        </Field>
        <div className="field" style={{ justifyContent: 'flex-end' }}>
          <label className="check"><input type="checkbox" checked={receipt} onChange={e => setReceipt(e.target.checked)} />Beleg vorhanden</label>
        </div>
      </div>
      <Notice kind="neutral">{RECEIPT_HINT}</Notice>
      <ReimbFields value={reimb} onChange={setReimb} />
    </Modal>
  );
}

/* ---------- Schnellerfassung ---------- */

interface QuickStop { locationId: string; mode: TransportMode; cost: string; arrive: string; until: string; activity: string }

export function QuickEntry({ date, onClose }: { date: string; onClose: () => void }) {
  const { data, update } = useStore();
  const station = stationOn(data, date);
  const firstLoc = station?.trainingLocationId ?? '';
  const [leave, setLeave] = useState('07:15');
  const [stops, setStops] = useState<QuickStop[]>([{ locationId: firstLoc, mode: 'CAR', cost: '', arrive: '08:00', until: '16:00', activity: '' }]);
  const [backMode, setBackMode] = useState<TransportMode>('CAR');
  const [backCost, setBackCost] = useState('');
  const [home, setHome] = useState('17:00');
  const [status, setStatus] = useState<BusinessTripStatus>('UNKNOWN');

  const set = (i: number, patch: Partial<QuickStop>) => setStops(s => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const times = [leave, ...stops.flatMap(s => [s.arrive, s.until]), home];
  const ordered = times.every((t, i) => timeValid(t) && (i === 0 || t >= times[i - 1]!));
  const costs = [...stops.map(s => s.cost), backCost].map(parseEuro);
  const bad = !ordered || stops.some(s => !s.locationId) || costs.some(c => Number.isNaN(c));

  const vehicleFor = (m: TransportMode) => data.vehicles.find(v => (m === 'CAR' ? v.kind === 'CAR' : v.kind !== 'CAR'))?.id;

  const save = async () => {
    await update(d => {
      d.events.push({ id: newId(), type: 'LEAVE_HOME', at: instant(date, leave) });
      let prevLoc = 'home';
      let prevTime = leave;
      stops.forEach((s, i) => {
        const c = parseEuro(s.cost);
        d.events.push({
          id: newId(), type: 'TRIP', start: instant(date, prevTime), end: instant(date, s.arrive),
          fromLocationId: prevLoc, toLocationId: s.locationId, mode: s.mode, vehicleId: MODES_WITH_KM.includes(s.mode) ? vehicleFor(s.mode) : undefined,
          costCents: MODES_WITH_COST.includes(s.mode) && c != null ? c : undefined, businessTripStatus: status,
        });
        d.events.push({
          id: newId(), type: 'STAY', locationId: s.locationId, stationId: station?.id, activity: s.activity.trim(),
          start: instant(date, s.arrive), end: instant(date, s.until),
        });
        prevLoc = s.locationId;
        prevTime = s.until;
        void i;
      });
      const bc = parseEuro(backCost);
      d.events.push({
        id: newId(), type: 'TRIP', start: instant(date, prevTime), end: instant(date, home),
        fromLocationId: prevLoc, toLocationId: 'home', mode: backMode, vehicleId: MODES_WITH_KM.includes(backMode) ? vehicleFor(backMode) : undefined,
        costCents: MODES_WITH_COST.includes(backMode) && bc != null ? bc : undefined, businessTripStatus: status,
      });
      d.events.push({ id: newId(), type: 'ARRIVE_HOME', at: instant(date, home) });
    });
    onClose();
  };

  const modeSelect = (value: TransportMode, onChange: (m: TransportMode) => void) => (
    <select value={value} onChange={e => onChange(e.target.value as TransportMode)}>
      {Object.entries(MODE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );

  return (
    <Modal open wide title="Schnellerfassung: Tagesablauf" onClose={onClose}
      footer={<><span className="small muted" style={{ marginRight: 'auto' }}>{!ordered ? 'Zeiten müssen aufsteigend sein' : ''}</span><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={bad} onClick={save}>Tag anlegen</button></>}>
      <p className="small muted" style={{ margin: 0 }}>Erzeugt Wohnung verlassen → Fahrt → Aufenthalt (→ weitere Orte) → Rückfahrt → Wohnung erreicht. Einzelheiten kannst du danach in der Timeline anpassen.</p>
      <div style={{ width: 180 }}><TimeInput label="Wohnung verlassen" value={leave} onChange={setLeave} /></div>
      {stops.map((s, i) => (
        <div key={i} className="card card-pad stack" style={{ boxShadow: 'none' }}>
          <div className="row"><h3>{i === 0 ? 'Erster Ort' : `${i + 1}. Ort`}</h3><span className="spacer" />
            {i > 0 && <button className="btn sm ghost danger" onClick={() => setStops(st => st.filter((_, j) => j !== i))}>Entfernen</button>}</div>
          <div className="grid-2">
            <LocationSelect label="Ort" value={s.locationId} onChange={v => set(i, { locationId: v })} includeHome={false} />
            <Field label={i === 0 ? 'Hinfahrt mit' : 'Fahrt dorthin mit'}>{modeSelect(s.mode, m => set(i, { mode: m }))}</Field>
          </div>
          {MODES_WITH_COST.includes(s.mode) && (
            <Field label="Fahrtkosten (€)" error={Number.isNaN(parseEuro(s.cost)) ? 'Ungültiger Betrag' : undefined}>
              <input type="text" inputMode="decimal" value={s.cost} onChange={e => set(i, { cost: e.target.value })} placeholder="z. B. 4,10" />
            </Field>
          )}
          <div className="grid-3">
            <TimeInput label="Ankunft" value={s.arrive} onChange={v => set(i, { arrive: v })} />
            <TimeInput label="Dort bis" value={s.until} onChange={v => set(i, { until: v })} />
            <Field label="Tätigkeit">
              <input type="text" list="activity-suggestions-q" value={s.activity} onChange={e => set(i, { activity: e.target.value })} placeholder="z. B. Sitzungsdienst" />
            </Field>
          </div>
        </div>
      ))}
      <datalist id="activity-suggestions-q">{ACTIVITY_SUGGESTIONS.map(a => <option key={a} value={a} />)}</datalist>
      {stops.length < 4 && (
        <div><button className="btn sm" onClick={() => setStops(st => [...st, { locationId: '', mode: 'PUBLIC_TRANSPORT', cost: '', arrive: st[st.length - 1]!.until, until: st[st.length - 1]!.until, activity: '' }])}>+ Weiteren Ort anhängen</button></div>
      )}
      <div className="grid-3">
        <Field label="Rückfahrt mit">{modeSelect(backMode, setBackMode)}</Field>
        {MODES_WITH_COST.includes(backMode) ? (
          <Field label="Kosten Rückfahrt (€)" error={Number.isNaN(parseEuro(backCost)) ? 'Ungültiger Betrag' : undefined}>
            <input type="text" inputMode="decimal" value={backCost} onChange={e => setBackCost(e.target.value)} />
          </Field>
        ) : <div />}
        <TimeInput label="Wohnung erreicht" value={home} onChange={setHome} />
      </div>
      <Field label="Dienstreise (für alle Fahrten)">
        <select value={status} onChange={e => setStatus(e.target.value as BusinessTripStatus)}>
          {Object.entries(TRIP_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <p className="small muted" style={{ margin: 0 }}>Fehlen Entfernungen oder Einzelfahrpreise, zeigt die Tagesansicht danach „Angaben fehlen“ an der jeweiligen Fahrt.</p>
    </Modal>
  );
}

/* ---------- Von anderem Tag übernehmen ---------- */

export function CopyDay({ date, onClose, existingTimed }: { date: string; onClose: () => void; existingTimed: number }) {
  const { data, update } = useStore();
  const candidates = useMemo(() => {
    const days = new Map<string, number>();
    for (const e of data.events) {
      if (!['LEAVE_HOME', 'ARRIVE_HOME', 'TRIP', 'STAY'].includes(e.type)) continue;
      const d = e.type === 'TRIP' || e.type === 'STAY' ? dateOf(e.start) : dateOf((e as { at: string }).at);
      if (d !== date) days.set(d, (days.get(d) ?? 0) + 1);
    }
    return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 40);
  }, [data, date]);
  const [src, setSrc] = useState(candidates.find(([d]) => d < date)?.[0] ?? candidates[0]?.[0] ?? '');
  const [withHome, setWithHome] = useState(true);

  const copy = async () => {
    await update(d => {
      const shift = (iso: string) => {
        const srcDay = dateOf(iso);
        const offset = Math.round((Date.parse(srcDay + 'T00:00:00Z') - Date.parse(src + 'T00:00:00Z')) / 86_400_000);
        return instant(addDays(date, offset), hhmmOf(iso));
      };
      const picked = d.events.filter(e => {
        if (e.type === 'LEAVE_HOME' || e.type === 'ARRIVE_HOME') return dateOf(e.at) === src;
        if (e.type === 'TRIP' || e.type === 'STAY') return dateOf(e.start) === src;
        if (e.type === 'WORK_AT_HOME') return withHome && e.date === src;
        return false;
      });
      const station = stationOn(d, date);
      for (const e of picked) {
        const c = structuredClone(e) as TimelineEvent;
        c.id = newId();
        if (c.type === 'LEAVE_HOME' || c.type === 'ARRIVE_HOME') c.at = shift(c.at);
        if (c.type === 'TRIP') { c.start = shift(c.start); if (c.end) c.end = shift(c.end); }
        if (c.type === 'STAY') { c.start = shift(c.start); c.end = shift(c.end); c.stationId = station?.id ?? c.stationId; }
        if (c.type === 'WORK_AT_HOME') c.date = date;
        d.events.push(c);
      }
    });
    onClose();
  };

  return (
    <Modal open title="Ablauf von anderem Tag übernehmen" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={!src} onClick={copy}>Übernehmen</button></>}>
      {candidates.length === 0 ? <p className="muted">Es gibt noch keinen anderen erfassten Tag.</p> : (
        <>
          <Field label="Vorlage-Tag">
            <select value={src} onChange={e => setSrc(e.target.value)}>
              {candidates.map(([d, n]) => <option key={d} value={d}>{new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' })} · {n} Einträge</option>)}
            </select>
          </Field>
          <label className="check"><input type="checkbox" checked={withHome} onChange={e => setWithHome(e.target.checked)} />„Arbeit in der Wohnung“ mit übernehmen</label>
          <p className="small muted" style={{ margin: 0 }}>Übernommen werden Uhrzeiten, Orte, Fahrten und Aufenthalte. Ausgaben, Mahlzeiten, Übernachtungen und Erstattungen werden nicht kopiert.</p>
          {existingTimed > 0 && <Notice kind="warn">Dieser Tag enthält bereits {existingTimed} zeitliche Einträge. Die übernommenen Einträge kommen hinzu – prüfe anschließend auf Dopplungen.</Notice>}
        </>
      )}
    </Modal>
  );
}

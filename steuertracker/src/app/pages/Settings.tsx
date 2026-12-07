import { useState } from 'react';
import type { Location, LocationKind, RouteEntry, Station, StationType, TriState, Vehicle, VehicleKind } from '../../domain/types';
import { RULES_2026 } from '../../rules/2026';
import { centsToInput, kmToInput, newId, parseEuro, parseKm, eur } from '../format';
import { Icon } from '../icons';
import { LOCATION_KIND_LABEL, STATION_TYPE_LABEL, TRISTATE_LABEL, VEHICLE_KIND_LABEL } from '../labels';
import { go } from '../router';
import { useStore } from '../store';
import { MONTHS } from '../timeutil';
import { Field, Modal, Notice, PageHead, Seg, useToast } from '../ui';
import { BackupPanel } from './Backup';

const SECTIONS = [
  ['grunddaten', 'Grunddaten'],
  ['orte', 'Orte'],
  ['stationen', 'Stationen'],
  ['fahrzeuge', 'Fahrzeuge'],
  ['strecken', 'Strecken'],
  ['deutschlandticket', 'Deutschlandticket'],
  ['datensicherung', 'Konto & Sicherung'],
] as const;

export function SettingsPage({ section }: { section?: string }) {
  const active = SECTIONS.some(([k]) => k === section) ? section! : 'grunddaten';
  return (
    <>
      <PageHead title="Einstellungen" sub="Stammdaten, die bei der Tageserfassung wiederverwendet werden." />
      <nav className="tabs" aria-label="Bereiche der Einstellungen">
        {SECTIONS.map(([k, l]) => <a key={k} href={`#/einstellungen/${k}`} className={k === active ? 'on' : ''}>{l}</a>)}
      </nav>
      {active === 'grunddaten' && <BasicsSection />}
      {active === 'orte' && <LocationsSection />}
      {active === 'stationen' && <StationsSection />}
      {active === 'fahrzeuge' && <VehiclesSection />}
      {active === 'strecken' && <RoutesSection />}
      {active === 'deutschlandticket' && <TicketSection />}
      {active === 'datensicherung' && <BackupPanel />}
    </>
  );
}

/* ---------------- Grunddaten ---------------- */
function BasicsSection() {
  const { data, update } = useStore();
  const toast = useToast();
  const home = data.locations.find(l => l.id === 'home')!;
  const [name, setName] = useState(data.profile.name);
  const [address, setAddress] = useState(home.address ?? '');
  const fw = data.assumptions.firstWorkplace;
  return (
    <div className="stack">
      <div className="card card-pad stack">
        <h2>Persönliche Grunddaten</h2>
        <div className="grid-2">
          <Field label="Name"><input type="text" value={name} onChange={e => setName(e.target.value)} /></Field>
          <Field label="Steuerjahr" hint="Version 1 unterstützt ausschließlich 2026."><input type="text" value="2026" disabled /></Field>
        </div>
        <Field label="Wohnung (Adresse)" hint="Start- und Endpunkt aller Fahrten. Wird nur in deinem Konto gespeichert.">
          <input type="text" value={address} onChange={e => setAddress(e.target.value)} placeholder="Straße, PLZ Ort" />
        </Field>
        <div className="row">
          <button className="btn primary" onClick={async () => {
            await update(d => {
              d.profile.name = name.trim();
              const h = d.locations.find(l => l.id === 'home')!;
              h.address = address.trim() || undefined;
            });
            toast('Gespeichert');
          }}>Speichern</button>
        </div>
      </div>

      <div className="card card-pad stack">
        <div className="row"><Icon name="shield" width={18} /><h2>Rechtsannahme: erste Tätigkeitsstätte</h2></div>
        <div className="row"><span className="badge ok">Keine erste Tätigkeitsstätte</span><span className="badge">{fw.validFrom} – {fw.validUntil}</span><span className="badge info">vom Nutzer festgelegt</span></div>
        <p className="muted small" style={{ margin: 0 }}>{fw.rationale}</p>
        <Notice kind="neutral">
          <p>{RULES_2026.FIRST_WORKPLACE_ASSUMPTION.description}</p>
          <p style={{ marginTop: 6 }}>Folge: Alle beruflichen Fahrten werden als Auswärtstätigkeit behandelt (§ 9 Abs. 1 S. 3 Nr. 4a EStG); die Entfernungspauschale kommt nicht zur Anwendung. Bewahre die Zuweisungsverfügungen der Stationen auf.</p>
        </Notice>
      </div>
    </div>
  );
}

/* ---------------- Orte ---------------- */
function LocationsSection() {
  const { data, update } = useStore();
  const [edit, setEdit] = useState<Location | null>(null);
  const toast = useToast();
  const used = (id: string) =>
    data.events.some(e => ('locationId' in e && e.locationId === id) || (e.type === 'TRIP' && (e.fromLocationId === id || e.toLocationId === id)))
    || data.routes.some(r => r.fromLocationId === id || r.toLocationId === id)
    || data.stations.some(s => s.trainingLocationId === id);
  const others = data.locations.filter(l => l.id !== 'home');
  return (
    <div className="card">
      <div className="card-pad row">
        <div><h2>Tätigkeitsorte</h2><p className="muted small" style={{ margin: '2px 0 0' }}>Gerichte, Behörden, Kanzlei, AG-Räume, Bibliothek … einmal anlegen, danach nur noch auswählen.</p></div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setEdit({ id: '', label: '', kind: 'COURT', country: 'DE' })}><Icon name="plus" width={16} />Ort anlegen</button>
      </div>
      {others.length === 0 ? (
        <div className="empty"><h3>Noch keine Orte</h3><p>Lege z. B. „LG München I“ und den Ort deiner Arbeitsgemeinschaft an.</p></div>
      ) : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Bezeichnung</th><th>Art</th><th>Adresse</th><th>Land</th><th /></tr></thead>
          <tbody>{others.map(l => (
            <tr key={l.id}>
              <td><b>{l.label}</b></td>
              <td className="muted">{LOCATION_KIND_LABEL[l.kind]}</td>
              <td className="muted small">{l.address || '—'}</td>
              <td>{l.country === 'DE' ? 'Inland' : <span className="badge warn">{l.country}</span>}</td>
              <td className="r" style={{ whiteSpace: 'nowrap' }}>
                <button className="icon-btn" aria-label="Bearbeiten" onClick={() => setEdit(l)}><Icon name="edit" /></button>
                <button className="icon-btn" aria-label="Löschen" onClick={async () => {
                  if (used(l.id)) { toast('Ort wird noch verwendet und kann nicht gelöscht werden.'); return; }
                  if (!confirm(`„${l.label}“ löschen?`)) return;
                  await update(d => { d.locations = d.locations.filter(x => x.id !== l.id); });
                }}><Icon name="trash" /></button>
              </td>
            </tr>))}
          </tbody>
        </table></div>
      )}
      <LocationDialog value={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

export function LocationDialog({ value, onClose, onSaved }: { value: Location | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const { update } = useStore();
  const [v, setV] = useState<Location | null>(value);
  const [lastValue, setLastValue] = useState<Location | null>(value);
  if (value !== lastValue) { setLastValue(value); setV(value); }
  if (!v) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
  const save = async () => {
    if (!v.label.trim()) return;
    const id = v.id || newId();
    await update(d => {
      const loc: Location = { ...v, id, label: v.label.trim(), address: v.address?.trim() || undefined, country: (v.country || 'DE').toUpperCase() };
      const i = d.locations.findIndex(x => x.id === id);
      if (i >= 0) d.locations[i] = loc; else d.locations.push(loc);
    });
    onSaved?.(id);
    onClose();
  };
  return (
    <Modal open title={v.id ? 'Ort bearbeiten' : 'Neuer Ort'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={!v.label.trim()} onClick={save}>Speichern</button></>}>
      <Field label="Bezeichnung"><input type="text" autoFocus value={v.label} onChange={e => setV({ ...v, label: e.target.value })} placeholder="z. B. LG München I" /></Field>
      <div className="grid-2">
        <Field label="Art">
          <select value={v.kind} onChange={e => setV({ ...v, kind: e.target.value as LocationKind })}>
            {Object.entries(LOCATION_KIND_LABEL).filter(([k]) => k !== 'HOME').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Land" hint="Inland = DE. Auslandsorte werden derzeit nicht berechnet.">
          <select value={v.country === 'DE' ? 'DE' : 'X'} onChange={e => setV({ ...v, country: e.target.value === 'DE' ? 'DE' : (v.country !== 'DE' ? v.country : 'AT') })}>
            <option value="DE">Inland (Deutschland)</option><option value="X">Ausland</option>
          </select>
        </Field>
      </div>
      {v.country !== 'DE' && (
        <Field label="Ländercode (ISO, zwei Buchstaben)"><input type="text" maxLength={2} value={v.country} onChange={e => setV({ ...v, country: e.target.value.toUpperCase() })} /></Field>
      )}
      <Field label="Adresse (optional)"><input type="text" value={v.address ?? ''} onChange={e => setV({ ...v, address: e.target.value })} /></Field>
    </Modal>
  );
}

/* ---------------- Stationen ---------------- */
function StationsSection() {
  const { data, update } = useStore();
  const [edit, setEdit] = useState<Station | null>(null);
  const list = [...data.stations].sort((a, b) => a.from.localeCompare(b.from));
  const overlaps = list.some((s, i) => i > 0 && s.from <= list[i - 1]!.to);
  return (
    <div className="card">
      <div className="card-pad row">
        <div><h2>Stationen 2026</h2><p className="muted small" style={{ margin: '2px 0 0' }}>Zeiträume der Ausbildungsstationen. Werden bei der Tageserfassung automatisch zugeordnet.</p></div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setEdit({ id: '', type: 'ZIVIL', label: '', from: '2026-01-01', to: '2026-03-31', otherWorkplaceAvailable: 'UNKNOWN' })}><Icon name="plus" width={16} />Station anlegen</button>
      </div>
      {overlaps && <div className="card-pad" style={{ paddingTop: 0 }}><Notice kind="warn">Stationszeiträume überschneiden sich. Die Tageserfassung ordnet dann die zuerst angelegte Station zu.</Notice></div>}
      {list.length === 0 ? (
        <div className="empty"><h3>Noch keine Stationen</h3><p>Die Angabe „anderer Arbeitsplatz verfügbar“ je Station entscheidet über die Tagespauschale.</p></div>
      ) : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Station</th><th>Zeitraum</th><th>Ausbildungsort</th><th>Anderer Arbeitsplatz</th><th /></tr></thead>
          <tbody>{list.map(s => (
            <tr key={s.id}>
              <td><b>{s.label || STATION_TYPE_LABEL[s.type]}</b><div className="tiny muted">{STATION_TYPE_LABEL[s.type]}</div></td>
              <td className="num small">{fmtD(s.from)} – {fmtD(s.to)}</td>
              <td className="muted small">{s.trainingLocationId ? data.locations.find(l => l.id === s.trainingLocationId)?.label : '—'}</td>
              <td>{s.otherWorkplaceAvailable === 'UNKNOWN' ? <span className="badge warn">unbekannt</span> : <span className="badge">{TRISTATE_LABEL[s.otherWorkplaceAvailable]}</span>}</td>
              <td className="r" style={{ whiteSpace: 'nowrap' }}>
                <button className="icon-btn" aria-label="Bearbeiten" onClick={() => setEdit(s)}><Icon name="edit" /></button>
                <button className="icon-btn" aria-label="Löschen" onClick={async () => {
                  if (!confirm(`Station „${s.label || STATION_TYPE_LABEL[s.type]}“ löschen?`)) return;
                  await update(d => { d.stations = d.stations.filter(x => x.id !== s.id); });
                }}><Icon name="trash" /></button>
              </td>
            </tr>))}
          </tbody>
        </table></div>
      )}
      <StationDialog value={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function StationDialog({ value, onClose }: { value: Station | null; onClose: () => void }) {
  const { data, update } = useStore();
  const [v, setV] = useState<Station | null>(value);
  const [lastValue, setLastValue] = useState<Station | null>(value);
  if (value !== lastValue) { setLastValue(value); setV(value); }
  if (!v) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
  const invalid = !v.from || !v.to || v.from > v.to || !v.from.startsWith('2026') || !v.to.startsWith('2026');
  return (
    <Modal open title={v.id ? 'Station bearbeiten' : 'Neue Station'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={invalid} onClick={async () => {
        const id = v.id || newId();
        await update(d => {
          const s = { ...v, id, label: v.label.trim() || STATION_TYPE_LABEL[v.type] };
          const i = d.stations.findIndex(x => x.id === id);
          if (i >= 0) d.stations[i] = s; else d.stations.push(s);
        });
        onClose();
      }}>Speichern</button></>}>
      <div className="grid-2">
        <Field label="Art">
          <select value={v.type} onChange={e => setV({ ...v, type: e.target.value as StationType })}>
            {Object.entries(STATION_TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Bezeichnung (optional)"><input type="text" value={v.label} onChange={e => setV({ ...v, label: e.target.value })} placeholder="z. B. Strafstation StA München I" /></Field>
      </div>
      <div className="grid-2">
        <Field label="Beginn"><input type="date" min="2026-01-01" max="2026-12-31" value={v.from} onChange={e => setV({ ...v, from: e.target.value })} /></Field>
        <Field label="Ende" error={v.from > v.to ? 'Ende liegt vor dem Beginn' : undefined}><input type="date" min="2026-01-01" max="2026-12-31" value={v.to} onChange={e => setV({ ...v, to: e.target.value })} /></Field>
      </div>
      <Field label="Ausbildungsort (optional)">
        <select value={v.trainingLocationId ?? ''} onChange={e => setV({ ...v, trainingLocationId: e.target.value || undefined })}>
          <option value="">—</option>
          {data.locations.filter(l => l.id !== 'home').map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </Field>
      <div className="field">
        <span>Steht dir in dieser Station dauerhaft ein anderer Arbeitsplatz zur Verfügung?</span>
        <Seg<TriState> value={v.otherWorkplaceAvailable} onChange={x => setV({ ...v, otherWorkplaceAvailable: x })}
          options={[{ value: 'NO', label: 'Nein' }, { value: 'YES', label: 'Ja' }, { value: 'UNKNOWN', label: 'Unbekannt' }]} />
        <small>Gemeint ist ein für büromäßige Arbeiten geeigneter Arbeitsplatz außerhalb der Wohnung (§ 4 Abs. 5 S. 1 Nr. 6c S. 2 EStG). „Nein“: Die Tagespauschale ist auch an Tagen mit Auswärtstätigkeit möglich. „Ja“: Nur an Tagen, an denen du überwiegend zu Hause gearbeitet hast.</small>
      </div>
    </Modal>
  );
}

/* ---------------- Fahrzeuge ---------------- */
function VehiclesSection() {
  const { data, update } = useStore();
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<VehicleKind>('CAR');
  const rate = (k: VehicleKind) => (k === 'CAR' ? RULES_2026.TRAVEL_CAR_PER_KM : RULES_2026.TRAVEL_OTHER_MOTORIZED_PER_KM);
  return (
    <div className="card">
      <div className="card-pad stack">
        <h2>Fahrzeuge</h2>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ flex: '2 1 200px' }}><Field label="Bezeichnung"><input type="text" value={label} onChange={e => setLabel(e.target.value)} placeholder="z. B. Golf" /></Field></div>
          <div style={{ flex: '2 1 200px' }}><Field label="Art">
            <select value={kind} onChange={e => setKind(e.target.value as VehicleKind)}>
              {Object.entries(VEHICLE_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></Field></div>
          <button className="btn primary" disabled={!label.trim()} onClick={async () => {
            await update(d => { d.vehicles.push({ id: newId(), label: label.trim(), kind }); });
            setLabel('');
          }}><Icon name="plus" width={16} />Hinzufügen</button>
        </div>
      </div>
      {data.vehicles.length > 0 && (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Fahrzeug</th><th>Art</th><th>Kilometersatz 2026</th><th /></tr></thead>
          <tbody>{data.vehicles.map((v: Vehicle) => (
            <tr key={v.id}>
              <td><b>{v.label}</b></td><td className="muted">{VEHICLE_KIND_LABEL[v.kind]}</td>
              <td className="small">{eur(rate(v.kind).params.centsPerKm)} je gefahrenem km <span className="muted">· {rate(v.kind).legalBasis}</span></td>
              <td className="r"><button className="icon-btn" aria-label="Löschen" onClick={async () => {
                if (data.events.some(e => e.type === 'TRIP' && e.vehicleId === v.id)) { alert('Fahrzeug wird in Fahrten verwendet.'); return; }
                await update(d => { d.vehicles = d.vehicles.filter(x => x.id !== v.id); });
              }}><Icon name="trash" /></button></td>
            </tr>))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

/* ---------------- Strecken ---------------- */
function RoutesSection() {
  const { data, update } = useStore();
  const [edit, setEdit] = useState<{ route: RouteEntry; isNew: boolean } | null>(null);
  const label = (id: string) => data.locations.find(l => l.id === id)?.label ?? '?';
  return (
    <div className="card">
      <div className="card-pad row">
        <div><h2>Strecken</h2><p className="muted small" style={{ margin: '2px 0 0' }}>Entfernung und ÖPNV-Einzelfahrpreis je Ortspaar. Gilt in beide Richtungen und wird für alle Fahrten wiederverwendet.</p></div>
        <span className="spacer" />
        <button className="btn primary" disabled={data.locations.length < 2} onClick={() => setEdit({ isNew: true, route: { fromLocationId: 'home', toLocationId: data.locations.find(l => l.id !== 'home')?.id ?? '', source: 'MANUAL' } })}><Icon name="plus" width={16} />Strecke anlegen</button>
      </div>
      <div className="card-pad" style={{ paddingTop: 0 }}>
        <Notice kind="neutral">Die Entfernung wird derzeit von dir eingegeben und als „Manuell angepasste Entfernung“ gekennzeichnet. Eine automatische Routenermittlung (nur auf ausdrücklichen Klick, mit Hinweis auf die übertragenen Daten) folgt.</Notice>
      </div>
      {data.routes.length === 0 ? (
        <div className="empty"><h3>Noch keine Strecken</h3><p>Du kannst Strecken auch direkt beim Erfassen einer Fahrt anlegen.</p></div>
      ) : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Von</th><th>Nach</th><th className="r">Entfernung</th><th className="r">ÖPNV-Einzelfahrt</th><th /></tr></thead>
          <tbody>{data.routes.map((r, i) => (
            <tr key={`${r.fromLocationId}-${r.toLocationId}-${i}`}>
              <td>{label(r.fromLocationId)}</td><td>{label(r.toLocationId)}</td>
              <td className="r num">{r.manualKm ?? r.routedKm ?? '—'} km {r.manualKm != null && <span className="badge info">manuell</span>}</td>
              <td className="r num">{r.singleFareCents != null ? eur(r.singleFareCents) : <span className="muted">—</span>}</td>
              <td className="r" style={{ whiteSpace: 'nowrap' }}>
                <button className="icon-btn" aria-label="Bearbeiten" onClick={() => setEdit({ isNew: false, route: r })}><Icon name="edit" /></button>
                <button className="icon-btn" aria-label="Löschen" onClick={async () => {
                  if (!confirm('Strecke löschen? Fahrten auf dieser Strecke zeigen dann „Angaben fehlen“.')) return;
                  await update(d => { d.routes.splice(i, 1); });
                }}><Icon name="trash" /></button>
              </td>
            </tr>))}
          </tbody>
        </table></div>
      )}
      <RouteDialog value={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

export function RouteDialog({ value, onClose }: { value: { route: RouteEntry; isNew: boolean } | null; onClose: () => void }) {
  const { data, update } = useStore();
  const [state, setState] = useState(value);
  const [last, setLast] = useState(value);
  const [km, setKm] = useState(kmToInput(value?.route.manualKm ?? value?.route.routedKm));
  const [fare, setFare] = useState(centsToInput(value?.route.singleFareCents));
  if (value !== last) {
    setLast(value); setState(value);
    setKm(kmToInput(value?.route.manualKm ?? value?.route.routedKm)); setFare(centsToInput(value?.route.singleFareCents));
  }
  if (!state) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
  const r = state.route;
  const kmVal = parseKm(km);
  const fareVal = parseEuro(fare);
  const same = r.fromLocationId === r.toLocationId;
  const dup = state.isNew && data.routes.some(x =>
    (x.fromLocationId === r.fromLocationId && x.toLocationId === r.toLocationId) || (x.fromLocationId === r.toLocationId && x.toLocationId === r.fromLocationId));
  const invalid = same || dup || Number.isNaN(kmVal) || Number.isNaN(fareVal) || (kmVal == null && fareVal == null) || !r.toLocationId;
  return (
    <Modal open title={state.isNew ? 'Neue Strecke' : 'Strecke bearbeiten'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={invalid} onClick={async () => {
        await update(d => {
          const next: RouteEntry = { fromLocationId: r.fromLocationId, toLocationId: r.toLocationId, source: 'MANUAL', manualKm: kmVal ?? undefined, singleFareCents: fareVal ?? undefined, routedKm: r.routedKm };
          const i = d.routes.findIndex(x => x.fromLocationId === r.fromLocationId && x.toLocationId === r.toLocationId);
          if (i >= 0 && !state.isNew) d.routes[i] = next; else d.routes.push(next);
        });
        onClose();
      }}>Speichern</button></>}>
      <div className="grid-2">
        <Field label="Von">
          <select value={r.fromLocationId} disabled={!state.isNew} onChange={e => setState({ ...state, route: { ...r, fromLocationId: e.target.value } })}>
            {data.locations.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </Field>
        <Field label="Nach" error={same ? 'Start und Ziel sind identisch' : dup ? 'Diese Strecke existiert bereits' : undefined}>
          <select value={r.toLocationId} disabled={!state.isNew} onChange={e => setState({ ...state, route: { ...r, toLocationId: e.target.value } })}>
            {data.locations.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Entfernung (km, einfache Strecke)" hint="Für Pkw/Motorrad: gefahrene Kilometer." error={Number.isNaN(kmVal) ? 'Bitte Zahl eingeben, z. B. 14,6' : undefined}>
          <input type="text" inputMode="decimal" value={km} onChange={e => setKm(e.target.value)} placeholder="z. B. 14,6" />
        </Field>
        <Field label="ÖPNV-Einzelfahrpreis (€)" hint="Für den Deutschlandticket-Vergleich." error={Number.isNaN(fareVal) ? 'Bitte Betrag eingeben, z. B. 4,10' : undefined}>
          <input type="text" inputMode="decimal" value={fare} onChange={e => setFare(e.target.value)} placeholder="z. B. 4,10" />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------------- Deutschlandticket ---------------- */
function TicketSection() {
  const { data, update } = useStore();
  const [price, setPrice] = useState('63,00');
  const p = parseEuro(price);
  const has = (m: string) => data.deutschlandticket.find(x => x.month === m);
  return (
    <div className="card card-pad stack">
      <div><h2>Deutschlandticket</h2><p className="muted small" style={{ margin: '2px 0 0' }}>Monate, in denen du ein selbst bezahltes Deutschlandticket hattest.</p></div>
      <Notice kind="neutral">
        <p>{RULES_2026.DEUTSCHLANDTICKET_AMORTIZATION.description}</p>
        <p style={{ marginTop: 6 }}>Dafür werden die mit dem Ticket gefahrenen beruflichen Strecken und deren Einzelfahrpreise (Einstellungen → Strecken) verwendet.</p>
      </Notice>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div style={{ width: 200 }}><Field label="Monatspreis für neue Monate (€)" error={Number.isNaN(p) ? 'Ungültiger Betrag' : undefined}>
          <input type="text" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></Field></div>
      </div>
      <div className="grid-3">
        {MONTHS.map((name, i) => {
          const m = `2026-${String(i + 1).padStart(2, '0')}`;
          const entry = has(m);
          return (
            <label key={m} className="check extra-item" style={{ alignItems: 'center' }}>
              <input type="checkbox" checked={!!entry} disabled={!entry && (p == null || Number.isNaN(p))} onChange={async e => {
                const on = e.target.checked;
                await update(d => {
                  d.deutschlandticket = d.deutschlandticket.filter(x => x.month !== m);
                  if (on && p != null && !Number.isNaN(p)) d.deutschlandticket.push({ month: m, priceCents: p });
                  d.deutschlandticket.sort((a, b) => a.month.localeCompare(b.month));
                });
              }} />
              <span style={{ flex: 1 }}>{name}</span>
              {entry && <span className="num small muted">{eur(entry.priceCents)}</span>}
            </label>
          );
        })}
      </div>
      <div><button className="btn sm ghost" onClick={() => go('kalender')}>Zum Kalender</button></div>
    </div>
  );
}

const fmtD = (d: string) => d.split('-').reverse().join('.');

import { useRef, useState } from 'react';
import { downloadBackup, parseBackup } from '../backup';
import { Icon } from '../icons';
import { useStore } from '../store';
import { Notice, useToast } from '../ui';
import { SYNC_TEXT } from '../labels';
import { DatenschutzLink } from './Login';

export function BackupPanel() {
  const { data, replaceAll, sync, syncNow, signOut, deleteAccount, email, mode, goToLogin } = useStore();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);

  const importFile = async (file: File) => {
    setErr(null);
    try {
      const next = parseBackup(await file.text());
      if (!confirm('Sicherung einspielen? Der aktuelle Datenbestand wird ersetzt (auf allen Geräten). Der bisherige Stand bleibt im Verlauf der Datenbank erhalten.')) return;
      await replaceAll(next);
      toast('Sicherung eingespielt');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="stack">
      {mode === 'guest' ? (
      <div className="card card-pad stack">
        <h2>Gastmodus</h2>
        <Notice kind="warn">
          <p>Du nutzt die App ohne Anmeldung. Deine Eingaben liegen nur in diesem Browser auf diesem Gerät und werden nirgends gesichert.
            Löschst du die Browserdaten, sind sie weg.</p>
        </Notice>
        <p className="small muted" style={{ margin: 0 }}>Mit einer Anmeldung werden deine bisherigen Einträge in dein Konto übernommen (EU-Server, nur für dich lesbar) und stehen auf allen Geräten zur Verfügung.</p>
        <div className="row"><button className="btn primary" onClick={goToLogin}>Anmelden oder Konto anlegen</button></div>
      </div>

) : (
      <div className="card card-pad stack">
        <h2>Konto & Synchronisierung</h2>
        <div className="grid-2">
          <div className="field"><span>Angemeldet als</span><div><b>{email}</b></div></div>
          <div className="field"><span>Status</span>
            <div className={`sync-pill ${sync.status}`} style={{ cursor: 'default', fontSize: '.9rem' }}><i />{SYNC_TEXT[sync.status]}</div>
            {sync.lastSyncedAt && <small>Zuletzt synchronisiert: {new Date(sync.lastSyncedAt).toLocaleString('de-DE')}</small>}
          </div>
        </div>
        <Notice kind="info">
          <p>Deine Eingaben werden in deinem Supabase-Konto in der EU (Region Irland) gespeichert und zwischen deinen Geräten abgeglichen.
            Nur du kannst sie lesen – das stellt die Datenbank selbst sicher. Die Steuerberechnung läuft weiterhin in deinem Browser.</p>
          <p style={{ marginTop: 6 }}>Ohne Internet arbeitest du mit der Kopie auf diesem Gerät weiter; Änderungen werden nachgeholt, sobald du wieder online bist.
            Die Datenbank bewahrt zusätzlich die letzten 50 Stände auf.</p>
        </Notice>
        <div className="row">
          <button className="btn" onClick={() => void syncNow()}>Jetzt synchronisieren</button>
          <button className="btn ghost danger" onClick={() => {
            if (confirm('Auf diesem Gerät abmelden? Die lokale Kopie wird von diesem Gerät entfernt; deine Daten bleiben in der Cloud.')) void signOut();
          }}>Abmelden</button>
        </div>
      </div>

)}
      <div className="card card-pad stack">
        <h2>Sicherung als Datei</h2>
        <p className="small muted" style={{ margin: 0 }}>Zusätzlich zur Cloud kannst du jederzeit eine Datei mit allen Eingaben herunterladen – oder eine Sicherung aus der früheren, rein lokalen Version hier einspielen.</p>
        <div className="row">
          <button className="btn primary" onClick={() => { downloadBackup(data); toast('Sicherung heruntergeladen'); }}><Icon name="download" width={16} />Sicherung herunterladen</button>
          <button className="btn" onClick={() => input.current?.click()}><Icon name="upload" width={16} />Sicherung einspielen</button>
          <input ref={input} type="file" accept="application/json,.json" hidden onChange={e => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = '';
          }} />
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          Umfang: {data.events.length} Ereignisse, {data.expenses.length} Ausgaben, {data.locations.length} Orte
        </p>
        {err && <Notice kind="warn">{err}</Notice>}
      </div>
      <DeletePanel guest={mode === 'guest'} onDelete={deleteAccount} onBackup={() => downloadBackup(data)} />
    </div>
  );
}

const CONFIRM_WORD = 'LÖSCHEN';

function DeletePanel({ guest, onDelete, onBackup }: { guest: boolean; onDelete: () => Promise<string | null>; onBackup: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true); setErr(null);
    const e = await onDelete();
    setBusy(false);
    if (e) setErr(e);
  };
  return (
    <div className="card card-pad stack danger-zone">
      <h2>Datenschutz & Löschung</h2>
      <p className="small muted" style={{ margin: 0 }}>Welche Daten verarbeitet werden, wo sie liegen und welche Rechte du hast, steht in den Datenschutzhinweisen.</p>
      <div className="row"><DatenschutzLink className="btn sm" /></div>
      <h3 style={{ marginTop: 8 }}>{guest ? 'Alle Daten auf diesem Gerät löschen' : 'Konto und alle Daten löschen'}</h3>
      <p className="small" style={{ margin: 0 }}>
        {guest
          ? 'Entfernt alle Gast-Eingaben aus diesem Browser. Das lässt sich nicht rückgängig machen.'
          : 'Löscht dein Konto, alle gespeicherten Steuerjahre und den gesamten Verlauf endgültig vom Server sowie die Kopie auf diesem Gerät. Das lässt sich nicht rückgängig machen. Lade vorher eine Sicherung herunter, wenn du die Daten behalten willst.'}
      </p>
      <div className="row"><button className="btn sm" onClick={onBackup}><Icon name="download" width={14} />Vorher Sicherung herunterladen</button></div>
      <label className="field">
        <span>Zur Bestätigung „{CONFIRM_WORD}“ eingeben</span>
        <input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-label="Bestätigung Löschen" />
      </label>
      {err && <Notice kind="warn">{err}</Notice>}
      <div className="row">
        <button className="btn danger" disabled={busy || typed.trim().toUpperCase() !== CONFIRM_WORD} onClick={() => void run()}>
          {busy ? 'Wird gelöscht …' : guest ? 'Gastdaten endgültig löschen' : 'Konto endgültig löschen'}
        </button>
      </div>
    </div>
  );
}

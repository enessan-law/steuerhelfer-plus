import { useEffect, useState } from 'react';
import { Icon, type IconName } from './icons';
import { CalendarPage } from './pages/Calendar';
import { ComingSoon, DashboardPage } from './pages/Dashboard';
import { DayPage } from './pages/Day';
import { SettingsPage } from './pages/Settings';
import { useRoute, type Route } from './router';
import { DatenschutzLink } from './pages/Login';
import { useStore } from './store';
import { Notice } from './ui';
import { SYNC_TEXT } from './labels';

const NAV: { key: Route['page']; href: string; label: string; icon: IconName; soon?: boolean }[] = [
  { key: 'dashboard', href: '#/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { key: 'kalender', href: '#/kalender', label: 'Kalender', icon: 'calendar' },
  { key: 'werbungskosten', href: '#/werbungskosten', label: 'Werbungskosten', icon: 'list', soon: true },
  { key: 'arbeitsmittel', href: '#/arbeitsmittel', label: 'Arbeitsmittel', icon: 'laptop', soon: true },
  { key: 'fortbildung', href: '#/fortbildung', label: 'Fortbildung', icon: 'book', soon: true },
  { key: 'arbeitszimmer', href: '#/arbeitszimmer', label: 'Arbeitszimmer', icon: 'door', soon: true },
  { key: 'jahresauswertung', href: '#/jahresauswertung', label: 'Jahresauswertung', icon: 'chart', soon: true },
  { key: 'steuer-check', href: '#/steuer-check', label: 'Steuer-Check', icon: 'check', soon: true },
  { key: 'einstellungen', href: '#/einstellungen', label: 'Einstellungen', icon: 'settings' },
];

export function App() {
  const route = useRoute();
  const { storageError, email, mode, goToLogin } = useStore();
  const [menu, setMenu] = useState(false);
  const activeKey = route.page === 'tag' ? 'kalender' : route.page;
  // Menü (mobil) bei jedem Seitenwechsel schließen
  useEffect(() => { setMenu(false); }, [route]);

  return (
    <div className="shell">
      <div className="topbar">
        <button className="icon-btn" aria-label="Menü" aria-expanded={menu} onClick={() => setMenu(m => !m)}><Icon name="menu" /></button>
        <b>Steuertracker 2026</b>
        <span className="spacer" />
        <SyncPill compact />
      </div>
      <aside className={`sidebar ${menu ? 'open' : ''}`} onClick={() => setMenu(false)}>
        <div className="brand">
          <div className="brand-mark"><svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round"><path d="M6 8h12M6 12h12M6 16h8" /></svg></div>
          <div><b>Steuertracker</b><span>Referendariat 2026</span></div>
        </div>
        <nav className="nav" aria-label="Hauptnavigation">
          {NAV.map(n => (
            <a key={n.key} href={n.href} className={activeKey === n.key ? 'active' : ''} aria-current={activeKey === n.key ? 'page' : undefined}>
              <Icon name={n.icon} />{n.label}{n.soon && <span className="soon">bald</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-foot">
          <SyncPill />
          {mode === 'cloud'
            ? <div style={{ marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={email}>{email}</div>
            : <button className="btn sm" style={{ marginTop: 8 }} onClick={e => { e.stopPropagation(); goToLogin(); }}>Anmelden & sichern</button>}
          <div onClick={e => e.stopPropagation()} style={{ marginTop: 6 }}><DatenschutzLink className="btn ghost sm" /></div>
        </div>
      </aside>
      <main className="main" id="main">
        {storageError && <div className="notice warn" style={{ marginBottom: 12 }}>{storageError}</div>}
        <ConflictBar />
        {mode === 'guest' && <GuestBar />}
        {route.page === 'dashboard' && <DashboardPage />}
        {route.page === 'kalender' && <CalendarPage month={route.month} />}
        {route.page === 'tag' && <DayPage key={route.date} date={route.date} />}
        {route.page === 'einstellungen' && <SettingsPage section={route.section} />}
        {route.page === 'werbungskosten' && <ComingSoon title="Werbungskosten" text="Detaillierte Liste aller berechneten Posten mit Filter – folgt mit der Jahresauswertung." />}
        {route.page === 'arbeitsmittel' && <ComingSoon title="Arbeitsmittel" text="Erfassung von Anschaffungen mit GWG-, Computer- und AfA-Prüfung – nächste Ausbaustufe." />}
        {route.page === 'fortbildung' && <ComingSoon title="Fortbildung" text="Repetitorium, Klausurenkurs, Fachliteratur, Onlinekurse – nächste Ausbaustufe." />}
        {route.page === 'arbeitszimmer' && <ComingSoon title="Arbeitszimmer" text="Vergleich tatsächliche Kosten, Jahrespauschale und Tagespauschale – nächste Ausbaustufe." />}
        {route.page === 'jahresauswertung' && <ComingSoon title="Jahresauswertung" text="Gesamtauswertung mit anklickbaren Beträgen und Excel-Export – folgt." />}
        {route.page === 'steuer-check' && <ComingSoon title="Steuer-Check" text="Vollständigkeitscheck und Erläuterung der Praxis-Pauschalen – folgt." />}
      </main>
    </div>
  );
}


function SyncPill({ compact = false }: { compact?: boolean }) {
  const { sync, syncNow } = useStore();
  const label = SYNC_TEXT[sync.status];
  return (
    <button className={`sync-pill ${sync.status}`} onClick={e => { e.stopPropagation(); void syncNow(); }}
      aria-label={`${label} – jetzt synchronisieren`}
      title={sync.lastSyncedAt ? `Zuletzt synchronisiert: ${new Date(sync.lastSyncedAt).toLocaleString('de-DE')} – klicken zum Aktualisieren` : 'Klicken zum Aktualisieren'}>
      <i />{compact ? (sync.status === 'synced' ? 'gespeichert' : sync.status === 'offline' ? 'offline' : sync.status === 'conflict' ? 'Konflikt' : '…') : label}
    </button>
  );
}

function ConflictBar() {
  const { sync, resolveConflict } = useStore();
  if (sync.status !== 'conflict' || !sync.conflict) return null;
  const when = sync.conflict.updatedAt ? new Date(sync.conflict.updatedAt).toLocaleString('de-DE') : 'zwischenzeitlich';
  return (
    <div className="conflict-bar">
      <Notice kind="warn">
        <p><b>Auf einem anderen Gerät wurde gespeichert</b> ({when}), während hier Änderungen offen waren. Es wurde nichts überschrieben.</p>
        <p style={{ marginTop: 4 }}>Welcher Stand soll gelten? Der andere wird automatisch als Sicherungsdatei heruntergeladen, damit nichts verloren geht.</p>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn sm primary" onClick={() => void resolveConflict('device')}>Stand dieses Geräts behalten</button>
          <button className="btn sm" onClick={() => void resolveConflict('cloud')}>Stand aus der Cloud übernehmen</button>
        </div>
      </Notice>
    </div>
  );
}

function GuestBar() {
  const { goToLogin, data } = useStore();
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const empty = data.events.length === 0 && data.locations.length <= 1;
  return (
    <div className="guest-bar">
      <Notice kind="info">
        <p><b>Gastmodus:</b> Du kannst alles ausprobieren. Deine Eingaben bleiben nur in diesem Browser auf diesem Gerät.
          {empty ? ' Am schnellsten: unter Einstellungen → Orte einen Ort anlegen und dann im Kalender einen Tag öffnen.' : ''}</p>
        <p style={{ marginTop: 4 }}>Mit einem Konto (Registrierung mit deinem Zugangscode) sicherst du sie und nutzt sie auf allen Geräten – bisherige Gast-Einträge werden dabei übernommen.</p>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn sm primary" onClick={goToLogin}>Anmelden oder Konto anlegen</button>
          <button className="btn sm ghost" onClick={() => setHidden(true)}>Später</button>
        </div>
      </Notice>
    </div>
  );
}

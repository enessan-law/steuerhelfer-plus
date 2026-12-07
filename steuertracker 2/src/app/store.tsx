/**
 * Application/State-Schicht.
 * - Anmeldung über Supabase Auth; ohne Anmeldung: Login-Seite oder Gastmodus (nur lokal).
 * - Gastdaten werden beim Login in das Konto übernommen.
 * - Datenbestand je Nutzer: lokale Kopie (offline) + Synchronisierung mit Supabase (SyncManager).
 * - Steuerberechnung läuft im Browser; berechnete Beträge werden nie gespeichert.
 */
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { TaxYearData } from '../domain/types';
import { calculateAnnualExpenses, type AnnualResult } from '../engine';
import { downloadBackup } from './backup';
import { deleteOwnAccount, supabase, supabaseRemote } from './cloud';
import { TAX_YEAR } from './config';
import { accessFlag, clearGuestData, clearLocalCopies, dexieCache, emptyYear, guestFlag, hasContent, loadGuestData, saveGuestData } from './db';
import { LoginPage, NewPasswordPage } from './pages/Login';
import { SyncManager, type SyncState } from './sync';
import { Modal, Notice } from './ui';

interface Store {
  data: TaxYearData;
  result: AnnualResult | null;
  engineError: string | null;
  update: (recipe: (draft: TaxYearData) => void) => Promise<void>;
  replaceAll: (data: TaxYearData) => Promise<void>;
  saving: boolean;
  storageError: string | null;
  sync: SyncState;
  syncNow: () => Promise<void>;
  resolveConflict: (keep: 'cloud' | 'device') => Promise<void>;
  signOut: () => Promise<void>;
  /** Cloud: Konto samt aller Daten endgültig löschen. Gast: alle Daten auf diesem Gerät löschen. Liefert Fehlertext oder null. */
  deleteAccount: () => Promise<string | null>;
  email: string;
  mode: 'guest' | 'cloud';
  /** Gastmodus: zur Anmeldung wechseln (Gastdaten bleiben erhalten und werden übernommen) */
  goToLogin: () => void;
}

const Ctx = createContext<Store | null>(null);

/* ---------------- Anmeldung ---------------- */

function useAuthSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovery, setRecovery] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session)).catch(() => setSession(null));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  return { session, recovery, endRecovery: () => setRecovery(false) };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const { session, recovery, endRecovery } = useAuthSession();
  const [guest, setGuest] = useState(guestFlag.get());
  const [access, setAccess] = useState(accessFlag.get());
  const [guestHasData, setGuestHasData] = useState(false);
  useEffect(() => { void loadGuestData().then(d => setGuestHasData(hasContent(d))); }, [guest, session]);
  useEffect(() => { if (session) { accessFlag.set(); setAccess(true); } }, [session]);

  if (session === undefined) return <div className="boot"><p>Lade …</p></div>;
  if (recovery && session) return <NewPasswordPage onDone={endRecovery} />;
  if (session) {
    return <CloudStore key={session.user.id} userId={session.user.id} email={session.user.email ?? ''}>{children}</CloudStore>;
  }
  // Gastmodus nur nach gültigem Zugangscode (geschlossene Nutzergruppe)
  if (guest && access) {
    return <GuestStore onLogin={() => { guestFlag.set(false); setGuest(false); }}>{children}</GuestStore>;
  }
  return (
    <LoginPage
      guestHasData={guestHasData}
      accessGranted={access}
      onGuest={() => { accessFlag.set(); setAccess(true); guestFlag.set(true); setGuest(true); }}
    />
  );
}

/* ---------------- Gastmodus: nur lokal ---------------- */

function GuestStore({ onLogin, children }: { onLogin: () => void; children: ReactNode }) {
  const [data, setData] = useState<TaxYearData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<TaxYearData | null>(null);

  useEffect(() => {
    void loadGuestData().then(async d => {
      const start = d ?? emptyYear();
      if (!d) await saveGuestData(start).catch(e => setError(String(e)));
      latest.current = start;
      setData(start);
    });
  }, []);

  const write = useCallback(async (next: TaxYearData) => {
    latest.current = next;
    setData(next);
    try { await saveGuestData(next); setError(null); }
    catch (e) { setError(`Speichern auf diesem Gerät fehlgeschlagen: ${String(e)}`); }
  }, []);

  const update = useCallback(async (recipe: (draft: TaxYearData) => void) => {
    if (!latest.current) return;
    const draft = structuredClone(latest.current);
    recipe(draft);
    await write(draft);
  }, [write]);

  const engine = useEngine(data);
  if (!data) return <div className="boot"><p>Lade …</p></div>;

  const sync: SyncState = { status: 'local', data, lastSyncedAt: null, error: null, conflict: null };
  return (
    <Ctx.Provider value={{
      data, ...engine, update, replaceAll: write, saving: false, storageError: error,
      sync, syncNow: async () => undefined, resolveConflict: async () => undefined,
      signOut: async () => onLogin(), email: '', mode: 'guest', goToLogin: onLogin,
      deleteAccount: async () => { await clearGuestData(); onLogin(); return null; },
    }}>
      {children}
    </Ctx.Provider>
  );
}

function useEngine(data: TaxYearData | null) {
  return useMemo(() => {
    if (!data) return { result: null as AnnualResult | null, engineError: null as string | null };
    try { return { result: calculateAnnualExpenses(data) as AnnualResult | null, engineError: null as string | null }; }
    catch (e) { return { result: null, engineError: e instanceof Error ? e.message : String(e) }; }
  }, [data]);
}

/* ---------------- Datenbestand mit Synchronisierung ---------------- */

function CloudStore({ userId, email, children }: { userId: string; email: string; children: ReactNode }) {
  const [manager, setManager] = useState<SyncManager | null>(null);
  const [sync, setSync] = useState<SyncState>({ status: 'loading', data: null, lastSyncedAt: null, error: null, conflict: null });
  const latest = useRef<TaxYearData | null>(null);
  /** Gastdaten, die auf eine Entscheidung warten (Konto hatte schon eigene Daten) */
  const [pendingGuest, setPendingGuest] = useState<TaxYearData | null>(null);
  const [takenOver, setTakenOver] = useState(false);

  useEffect(() => {
    let m: SyncManager | null = null;
    let unsub = () => undefined as unknown;
    let cancelled = false;
    (async () => {
      // Gastdaten dieses Geräts (falls vorhanden) als Startbestand für ein noch leeres Konto
      const guestData = await loadGuestData();
      const guestUseful = hasContent(guestData);
      if (cancelled) return;
      m = new SyncManager(userId, TAX_YEAR, supabaseRemote, dexieCache, () => (guestUseful ? guestData! : emptyYear()));
      unsub = m.subscribe(s => { latest.current = s.data; setSync(s); });
      setManager(m);
      const outcome = await m.init();
      if (cancelled) return;
      guestFlag.set(false);
      if (!guestUseful) { if (guestData) await clearGuestData(); return; }
      if (outcome === 'created-from-start') {
        // Konto war leer → Gastdaten wurden übernommen
        await m.flush();
        if (!m.hasUnsyncedChanges) { await clearGuestData(); setTakenOver(true); }
      } else if (outcome === 'adopted' || outcome === 'pushed' || outcome === 'created-from-cache') {
        // Konto hat bereits Daten → Nutzer entscheidet
        setPendingGuest(guestData!);
      }
      // offline/Konflikt: Gastdaten bleiben lokal liegen und werden beim nächsten Start erneut angeboten
    })();
    return () => { cancelled = true; unsub(); m?.dispose(); };
  }, [userId]);

  useEffect(() => {
    if (!takenOver) return;
    const t = setTimeout(() => setTakenOver(false), 4000);
    return () => clearTimeout(t);
  }, [takenOver]);

  const decideGuest = useCallback(async (choice: 'replace' | 'discard') => {
    if (!pendingGuest || !manager) return;
    if (choice === 'replace') {
      downloadBackup(manager.snapshot.data!, 'bisheriger-kontostand');
      await manager.change(pendingGuest);
      await manager.flush();
    } else {
      downloadBackup(pendingGuest, 'gastdaten');
    }
    await clearGuestData();
    setPendingGuest(null);
  }, [pendingGuest, manager]);

  // Zurück in der App → neuere Stände anderer Geräte holen; wieder online → ausstehende Änderungen senden
  useEffect(() => {
    if (!manager) return;
    const onVisible = () => { if (document.visibilityState === 'visible') void manager.refresh(); };
    const onOnline = () => void manager.flush();
    const onHide = () => { if (document.visibilityState === 'hidden') void manager.flush(); };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (manager.hasUnsyncedChanges) { void manager.flush(); e.preventDefault(); }
    };
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [manager]);

  const update = useCallback(async (recipe: (draft: TaxYearData) => void) => {
    const base = latest.current;
    if (!base || !manager) return;
    const draft = structuredClone(base);
    recipe(draft);
    latest.current = draft;
    await manager.change(draft);
  }, [manager]);

  const replaceAll = useCallback(async (next: TaxYearData) => {
    if (!manager) return;
    latest.current = next;
    await manager.change(next);
    await manager.flush();
  }, [manager]);

  const syncNow = useCallback(async () => { if (manager) { await manager.flush(); await manager.refresh(); } }, [manager]);

  const resolveConflict = useCallback(async (keep: 'cloud' | 'device') => {
    if (!manager) return;
    const discarded = await manager.resolveConflict(keep);
    // Nichts geht verloren: der nicht gewählte Stand wird als Datei gesichert
    if (discarded) downloadBackup(discarded, keep === 'cloud' ? 'verworfener-geraetestand' : 'verworfener-cloudstand');
  }, [manager]);

  const signOut = useCallback(async () => {
    if (manager?.hasUnsyncedChanges) {
      await manager.flush();
      if (manager.hasUnsyncedChanges && !confirm('Es gibt Änderungen, die noch nicht in der Cloud gespeichert sind (keine Verbindung). Trotzdem abmelden? Die Änderungen gehen dann verloren.')) return;
    }
    await clearLocalCopies();
    await supabase.auth.signOut();
  }, [manager]);

  const deleteAccount = useCallback(async () => {
    const err = await deleteOwnAccount();
    if (err) return err;
    manager?.dispose();
    await clearLocalCopies();
    await clearGuestData();
    guestFlag.set(false);
    await supabase.auth.signOut({ scope: 'local' });
    return null;
  }, [manager]);

  const data = sync.data;
  const { result, engineError } = useEngine(data);

  if (!data) {
    return (
      <div className="boot">
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', maxWidth: 420, padding: 16 }}>
          {sync.status === 'loading' ? <p>Lade deine Daten …</p> : (
            <>
              <p className="error">{sync.error ?? 'Daten konnten nicht geladen werden.'}</p>
              <div className="row">
                <button className="btn primary" onClick={() => location.reload()}>Erneut versuchen</button>
                <button className="btn" onClick={() => void supabase.auth.signOut()}>Abmelden</button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <Ctx.Provider value={{
      data, result, engineError, update, replaceAll,
      saving: sync.status === 'saving' || sync.status === 'pending',
      storageError: sync.status === 'error' ? sync.error : null,
      sync, syncNow, resolveConflict, signOut, deleteAccount, email, mode: 'cloud', goToLogin: () => undefined,
    }}>
      {takenOver && <div className="toast" role="status">Gastdaten wurden in dein Konto übernommen</div>}
      <Modal open={!!pendingGuest} title="Gastdaten übernehmen?" onClose={() => void decideGuest('discard')}
        footer={<>
          <button className="btn" onClick={() => void decideGuest('discard')}>Kontodaten behalten</button>
          <button className="btn primary" onClick={() => void decideGuest('replace')}>Gastdaten übernehmen</button>
        </>}>
        <p style={{ margin: 0 }}>In deinem Konto sind bereits Daten gespeichert. Auf diesem Gerät gibt es außerdem Einträge aus dem Gastmodus.</p>
        <Notice kind="neutral">
          <p><b>Gastdaten übernehmen:</b> Die Gastdaten ersetzen den Stand im Konto. Der bisherige Kontostand wird als Datei heruntergeladen und bleibt zusätzlich im Verlauf der Datenbank erhalten.</p>
          <p style={{ marginTop: 6 }}><b>Kontodaten behalten:</b> Die Gastdaten werden als Datei heruntergeladen und von diesem Gerät entfernt.</p>
        </Notice>
      </Modal>
      {children}
    </Ctx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider fehlt');
  return s;
}

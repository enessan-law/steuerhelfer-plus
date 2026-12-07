import { useState, type FormEvent } from 'react';
import { authErrorText, checkAccessCode, registerWithCode, supabase } from '../cloud';
import { Icon } from '../icons';
import { Field, Modal, Notice } from '../ui';
import { DatenschutzText } from './Datenschutz';

type Mode = 'login' | 'register' | 'reset' | 'code';

/** Zugangscode aus dem Einladungslink (?zugang=…) übernehmen. */
function codeFromUrl(): string {
  try { return new URLSearchParams(window.location.search).get('zugang') ?? ''; } catch { return ''; }
}

export function DatenschutzLink({ className = 'btn ghost sm' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>Datenschutzhinweise</button>
      <Modal open={open} title="Datenschutzhinweise" onClose={() => setOpen(false)} wide>
        <DatenschutzText />
      </Modal>
    </>
  );
}

const redirectUrl = () => `${window.location.origin}${window.location.pathname}`;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card card">
        <div className="brand" style={{ padding: '0 0 18px' }}>
          <div className="brand-mark"><svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round"><path d="M6 8h12M6 12h12M6 16h8" /></svg></div>
          <div><b>Steuertracker</b><span>Referendariat 2026</span></div>
        </div>
        {children}
      </div>
      <p className="tiny muted auth-foot"><Icon name="shield" width={13} style={{ verticalAlign: -2 }} /> Geschlossener, unentgeltlicher Nutzerkreis (Zugang nur mit Einladungscode). Daten werden verschlüsselt übertragen und in der EU (Supabase, Irland) gespeichert; jeder Nutzer sieht nur seine eigenen Daten.</p>
      <div className="auth-links"><DatenschutzLink /></div>
    </div>
  );
}

export function LoginPage({ onGuest, guestHasData = false, accessGranted = false }: { onGuest?: () => void; guestHasData?: boolean; accessGranted?: boolean }) {
  const initialCode = codeFromUrl();
  const [mode, setMode] = useState<Mode>(initialCode && !accessGranted ? 'register' : 'login');
  const [code, setCode] = useState(initialCode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null); setInfo(null);
    if (mode === 'code') {
      if (!code.trim()) { setError('Bitte gib deinen Zugangscode ein.'); return; }
      setBusy(true);
      try {
        if (await checkAccessCode(code)) onGuest?.();
        else setError('Dieser Zugangscode ist nicht gültig oder abgelaufen.');
      } catch { setError('Der Zugangscode konnte nicht geprüft werden. Bitte versuche es später erneut.'); }
      finally { setBusy(false); }
      return;
    }
    if (mode === 'register' && !code.trim()) { setError('Für die Registrierung brauchst du einen Zugangscode.'); return; }
    if (mode === 'register' && password !== password2) { setError('Die Passwörter stimmen nicht überein.'); return; }
    if (mode !== 'reset' && password.length < 8) { setError('Das Passwort muss mindestens 8 Zeichen haben.'); return; }
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) setError(authErrorText(error.message));
      } else if (mode === 'register') {
        const err = await registerWithCode(email.trim(), password, code);
        if (err) setError(err);
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectUrl() });
        if (error) setError(authErrorText(error.message));
        else { setInfo('Falls ein Konto mit dieser Adresse existiert, ist eine E-Mail zum Zurücksetzen unterwegs. Öffne den Link auf diesem Gerät.'); setMode('login'); }
      }
    } catch (err) {
      setError(authErrorText(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'login' ? 'Anmelden' : mode === 'register' ? 'Konto anlegen' : mode === 'code' ? 'Mit Zugangscode ausprobieren' : 'Passwort zurücksetzen';
  const codeField = (
    <Field label="Zugangscode" hint="Den Code bekommst du per Einladung.">
      <input autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={e => setCode(e.target.value)} placeholder="REF26-XXXXX-XXXXX" />
    </Field>
  );
  return (
    <Shell>
      <form className="stack" onSubmit={submit} noValidate>
        <h1 style={{ fontSize: '1.3rem' }}>{title}</h1>
        {guestHasData && (mode === 'login' || mode === 'register') && (
          <Notice kind="info">Deine Einträge aus dem Gastmodus werden nach der Anmeldung in dein Konto übernommen.</Notice>
        )}
        {info && <Notice kind="info">{info}</Notice>}
        {mode === 'code' && (
          <p className="small muted" style={{ margin: 0 }}>Im Gastmodus bleiben deine Eingaben nur auf diesem Gerät. Wenn du später ein Konto anlegst, werden sie übernommen.</p>
        )}
        {(mode === 'code' || mode === 'register') && codeField}
        {mode !== 'code' && <Field label="E-Mail"><input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></Field>}
        {(mode === 'login' || mode === 'register') && (
          <Field label="Passwort" hint={mode === 'register' ? 'Mindestens 8 Zeichen.' : undefined}>
            <input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required value={password} onChange={e => setPassword(e.target.value)} />
          </Field>
        )}
        {mode === 'register' && (
          <Field label="Passwort wiederholen"><input type="password" autoComplete="new-password" required value={password2} onChange={e => setPassword2(e.target.value)} /></Field>
        )}
        {error && <Notice kind="warn">{error}</Notice>}
        <button className="btn primary" type="submit" disabled={busy || (mode === 'code' ? !code.trim() : !email.trim())}>{busy ? 'Bitte warten …' : title}</button>
        <div className="row small" style={{ justifyContent: 'space-between' }}>
          {mode === 'login' ? (
            <>
              <button type="button" className="btn ghost sm" onClick={() => { setMode('register'); setError(null); }}>Konto anlegen</button>
              <button type="button" className="btn ghost sm" onClick={() => { setMode('reset'); setError(null); }}>Passwort vergessen?</button>
            </>
          ) : (
            <button type="button" className="btn ghost sm" onClick={() => { setMode('login'); setError(null); }}>Zurück zur Anmeldung</button>
          )}
        </div>
        {onGuest && mode === 'login' && (
          <>
            <div className="auth-or">oder</div>
            {accessGranted
              ? <button type="button" className="btn" onClick={onGuest}>{guestHasData ? 'Zurück zum Gastmodus' : 'Ohne Konto ausprobieren'}</button>
              : <button type="button" className="btn" onClick={() => { setMode('code'); setError(null); }}>Mit Zugangscode ausprobieren</button>}
            <p className="tiny muted" style={{ margin: 0, textAlign: 'center' }}>
              Der Steuertracker ist ein privates Projekt für einen geschlossenen Kreis von Referendarinnen und Referendaren. Zugang nur mit Einladungscode.
            </p>
          </>
        )}
      </form>
    </Shell>
  );
}

export function NewPasswordPage({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) { setError('Das Passwort muss mindestens 8 Zeichen haben.'); return; }
    if (password !== password2) { setError('Die Passwörter stimmen nicht überein.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(authErrorText(error.message)); else onDone();
  };
  return (
    <Shell>
      <form className="stack" onSubmit={submit} noValidate>
        <h1 style={{ fontSize: '1.3rem' }}>Neues Passwort festlegen</h1>
        <Field label="Neues Passwort" hint="Mindestens 8 Zeichen."><input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
        <Field label="Passwort wiederholen"><input type="password" autoComplete="new-password" value={password2} onChange={e => setPassword2(e.target.value)} /></Field>
        {error && <Notice kind="warn">{error}</Notice>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Bitte warten …' : 'Passwort speichern'}</button>
      </form>
    </Shell>
  );
}

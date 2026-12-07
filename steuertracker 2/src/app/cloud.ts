/**
 * Anbindung an Supabase: Login und Zugriff auf die Tabelle public.tax_years.
 * Zugriffsschutz erfolgt in der Datenbank (Row Level Security: nur eigene Zeilen).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { TaxYearData } from '../domain/types';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import { SCHEMA_VERSION } from './db';
import { RemoteAuthError, RemoteConflict, type Remote, type RemoteRow } from './sync';

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
});

interface Row { data: TaxYearData; revision: number; updated_at: string }

function fail(error: { code?: string; message: string; status?: number } | null): never {
  if (error?.code === 'PGRST301' || error?.status === 401 || error?.code === '42501') {
    throw new RemoteAuthError('Anmeldung abgelaufen oder keine Berechtigung. Bitte neu anmelden.');
  }
  throw new Error(error?.message ?? 'Unbekannter Fehler');
}

export const supabaseRemote: Remote = {
  async fetch(year: number): Promise<RemoteRow | null> {
    const { data, error } = await supabase.from('tax_years').select('data, revision, updated_at').eq('year', year).maybeSingle<Row>();
    if (error) fail(error);
    return data ? { data: data.data, revision: data.revision, updatedAt: data.updated_at } : null;
  },
  async insert(year: number, payload: TaxYearData): Promise<number> {
    const { data, error } = await supabase.from('tax_years')
      .insert({ year, data: payload, schema_version: SCHEMA_VERSION })
      .select('revision').single<{ revision: number }>();
    if (error?.code === '23505') throw new RemoteConflict();
    if (error) fail(error);
    return data!.revision;
  },
  async update(year: number, payload: TaxYearData, expectedRevision: number): Promise<number> {
    const { data, error } = await supabase.from('tax_years')
      .update({ data: payload, schema_version: SCHEMA_VERSION })
      .eq('year', year).eq('revision', expectedRevision)
      .select('revision');
    if (error) fail(error);
    const rows = (data ?? []) as { revision: number }[];
    if (rows.length === 0) throw new RemoteConflict();
    return rows[0]!.revision;
  },
};

export function authErrorText(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-Mail oder Passwort ist falsch.';
  if (m.includes('email not confirmed')) return 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Bestätigungsmail.';
  if (m.includes('user already registered')) return 'Für diese E-Mail-Adresse gibt es bereits ein Konto. Bitte anmelden.';
  if (m.includes('password should be at least') || m.includes('weak password')) return 'Das Passwort ist zu kurz oder zu schwach (mindestens 8 Zeichen).';
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'Neue Registrierungen sind für diese App deaktiviert.';
  if (m.includes('rate limit')) return 'Zu viele Versuche. Bitte warte einen Moment.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Keine Verbindung zum Server. Prüfe deine Internetverbindung.';
  return message;
}

/* ---------- Server-Funktionen (Edge Functions) ---------- */

async function callFunction<T>(name: string, body: unknown, accessToken?: string): Promise<{ status: number; data: T }> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${accessToken ?? SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: JSON.stringify(body),
  });
  let data: T;
  try { data = await res.json() as T; } catch { data = {} as T; }
  return { status: res.status, data };
}

/** Zugangscode prüfen (für Gastmodus und Registrierung). */
export async function checkAccessCode(code: string): Promise<boolean> {
  const { data } = await callFunction<{ valid?: boolean }>('zugang', { action: 'check', code });
  return data.valid === true;
}

/** Konto nur mit gültigem Zugangscode anlegen; danach direkt anmelden. */
export async function registerWithCode(email: string, password: string, code: string): Promise<string | null> {
  const { status, data } = await callFunction<{ ok?: boolean; error?: string }>('zugang', { action: 'register', code, email, password });
  if (status !== 200 || !data.ok) return data.error ?? 'Registrierung fehlgeschlagen.';
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  return error ? authErrorText(error.message) : null;
}

/** Eigenes Konto samt aller Daten endgültig löschen. */
export async function deleteOwnAccount(): Promise<string | null> {
  const { data: s } = await supabase.auth.getSession();
  const token = s.session?.access_token;
  if (!token) return 'Nicht angemeldet.';
  const { status, data } = await callFunction<{ ok?: boolean; error?: string }>('konto-loeschen', {}, token);
  return status === 200 && data.ok ? null : (data.error ?? 'Löschen fehlgeschlagen.');
}

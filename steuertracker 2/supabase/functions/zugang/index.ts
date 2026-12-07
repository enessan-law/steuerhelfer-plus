// Edge Function „zugang“: Zugangscode prüfen und Konten nur mit gültigem Code anlegen.
// Öffentliche Registrierung ist in Supabase abgeschaltet; neue Konten entstehen ausschließlich hier.
// Aufruf ohne Anmeldung (verify_jwt = false); die Service-Rolle bleibt auf dem Server.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const normalize = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Methode nicht erlaubt.' }, 405);

  let body: { action?: string; code?: string; email?: string; password?: string };
  try { body = await req.json(); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }

  const code = normalize(String(body.code ?? ''));
  if (code.length < 8 || code.length > 64) {
    await new Promise(r => setTimeout(r, 400));
    return json({ valid: false, error: 'Zugangscode ungültig oder abgelaufen.' }, body.action === 'register' ? 403 : 200);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: invite } = await admin
    .from('invite_codes')
    .select('id, max_uses, uses, active, expires_at')
    .eq('code_hash', await sha256(code))
    .maybeSingle();

  const valid = !!invite && invite.active && invite.uses < invite.max_uses
    && (!invite.expires_at || new Date(invite.expires_at) > new Date());

  if (body.action === 'check') {
    if (!valid) await new Promise(r => setTimeout(r, 400)); // bremst Durchprobieren
    return json({ valid });
  }

  if (body.action === 'register') {
    if (!valid) { await new Promise(r => setTimeout(r, 400)); return json({ error: 'Zugangscode ungültig oder abgelaufen.' }, 403); }
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!EMAIL.test(email)) return json({ error: 'Bitte eine gültige E-Mail-Adresse eingeben.' }, 400);
    if (password.length < 8) return json({ error: 'Das Passwort muss mindestens 8 Zeichen haben.' }, 400);

    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {
      const exists = /already|registered|exists/i.test(error.message);
      return json({ error: exists ? 'Für diese E-Mail-Adresse gibt es bereits ein Konto. Bitte anmelden.' : 'Registrierung fehlgeschlagen. Bitte später erneut versuchen.' }, exists ? 409 : 500);
    }
    await admin.from('invite_codes').update({ uses: invite!.uses + 1 }).eq('id', invite!.id);
    return json({ ok: true });
  }

  return json({ error: 'Unbekannte Aktion.' }, 400);
});

// Edge Function „konto-loeschen“: Angemeldeter Nutzer löscht sein Konto samt aller Daten (Art. 17 DSGVO).
// Die Zeilen in tax_years und tax_year_history werden über „on delete cascade“ mitgelöscht.
// verify_jwt = false, weil der Aufruf mit dem öffentlichen Schlüssel erfolgt; die Identität wird hier
// anhand des mitgesendeten Sitzungs-Tokens geprüft – gelöscht wird ausschließlich das eigene Konto.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Methode nicht erlaubt.' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Nicht angemeldet.' }, 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return json({ error: 'Anmeldung ungültig oder abgelaufen.' }, 401);

  const { error: delError } = await admin.auth.admin.deleteUser(data.user.id);
  if (delError) return json({ error: 'Löschen fehlgeschlagen. Bitte später erneut versuchen.' }, 500);
  return json({ ok: true });
});

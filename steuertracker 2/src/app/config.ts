/**
 * Öffentliche Supabase-Konfiguration.
 * Der „publishable key“ ist bewusst öffentlich (er steht in jeder Website, die Supabase nutzt).
 * Geschützt werden die Daten durch Login + Row Level Security in der Datenbank – niemals das
 * Datenbank-Passwort oder den Service-Role-Key hier eintragen.
 */
export const SUPABASE_URL = 'https://pxjlhdgygqhifrwlnwcy.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_lxpneQu67L2vncQH_mOOfA_WOiv12fl';
export const TAX_YEAR = 2026 as const;

/**
 * Angaben für die Datenschutzhinweise (Art. 13 DSGVO). Leer = Platzhalter wird angezeigt.
 * Bitte Namen und eine Kontakt-E-Mail eintragen, bevor die App weitergegeben wird.
 */
export const DATENSCHUTZ = {
  verantwortlicher: '',
  kontakt: '',
  stand: 'Dezember 2026',
};

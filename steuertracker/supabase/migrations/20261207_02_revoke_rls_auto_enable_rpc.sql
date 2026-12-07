-- Event-Trigger-Funktion (von Supabase beim Projektstart angelegt) nicht über die API aufrufbar machen.
-- Behebt Supabase-Sicherheitshinweise 0028/0029. Die automatische RLS-Aktivierung für neue Tabellen funktioniert weiter (geprüft).
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

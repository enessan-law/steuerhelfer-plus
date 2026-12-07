-- Geschlossener Nutzerkreis: Einladungscodes.
-- Gespeichert wird nur der SHA-256-Hash des normalisierten Codes (Großbuchstaben, nur A–Z/0–9).
-- Kein Zugriff für anon/authenticated; Prüfung und Registrierung ausschließlich über die
-- Edge Function "zugang" (Service-Role, serverseitig).
create table if not exists public.invite_codes (
  id          bigint generated always as identity primary key,
  code_hash   text not null unique,
  label       text,
  max_uses    integer not null default 25,
  uses        integer not null default 0,
  expires_at  timestamptz,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

alter table public.invite_codes enable row level security;
-- bewusst keine Policies: anon und authenticated haben keinen Zugriff
revoke all on public.invite_codes from anon, authenticated;

-- Neuen Code anlegen (Klartext nur einmal verwenden und sicher weitergeben):
-- insert into public.invite_codes (code_hash, label, max_uses, expires_at)
-- values (encode(extensions.digest('REF26XXXXXXXXXX', 'sha256'), 'hex'), 'Bezeichnung', 30, '2027-12-31');

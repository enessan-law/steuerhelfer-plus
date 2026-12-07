-- Steuertracker: ein Datensatz je Nutzer und Steuerjahr (Eingaben als JSON).
-- Berechnete Beträge werden NICHT gespeichert; die Tax Engine läuft im Browser.
-- Angewendet auf Projekt STEUERHELFER+ (pxjlhdgygqhifrwlnwcy) am 07.12.2026.

create table public.tax_years (
  user_id        uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  year           smallint    not null check (year between 2026 and 2100),
  data           jsonb       not null,
  schema_version integer     not null default 1 check (schema_version > 0),
  revision       integer     not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (user_id, year),
  constraint tax_years_data_is_object check (jsonb_typeof(data) = 'object'),
  constraint tax_years_data_size check (pg_column_size(data) < 5 * 1024 * 1024)
);

comment on table public.tax_years is 'Steuertracker: Eingabedaten je Nutzer und Steuerjahr (TaxYearData als JSON).';
comment on column public.tax_years.revision is 'Wird bei jedem Update automatisch erhöht; Grundlage für Konflikterkennung zwischen Geräten.';

create table public.tax_year_history (
  id             bigint generated always as identity primary key,
  user_id        uuid        not null references auth.users (id) on delete cascade,
  year           smallint    not null,
  revision       integer     not null,
  data           jsonb       not null,
  schema_version integer     not null,
  saved_at       timestamptz not null default now()
);
create index tax_year_history_user_year_idx on public.tax_year_history (user_id, year, revision desc);

comment on table public.tax_year_history is 'Steuertracker: automatische Sicherung früherer Stände (die letzten 50 je Nutzer und Jahr).';

create or replace function public.tax_years_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.revision   := 1;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  new.user_id    := old.user_id;
  new.year       := old.year;
  new.created_at := old.created_at;
  new.revision   := old.revision + 1;
  new.updated_at := now();

  insert into public.tax_year_history (user_id, year, revision, data, schema_version)
  values (old.user_id, old.year, old.revision, old.data, old.schema_version);

  delete from public.tax_year_history h
  where h.user_id = old.user_id
    and h.year = old.year
    and h.id not in (
      select h2.id from public.tax_year_history h2
      where h2.user_id = old.user_id and h2.year = old.year
      order by h2.revision desc
      limit 50
    );

  return new;
end;
$$;

create trigger tax_years_before_write
before insert or update on public.tax_years
for each row execute function public.tax_years_before_write();

revoke all on public.tax_years from anon, authenticated;
revoke all on public.tax_year_history from anon, authenticated;
grant select, insert, update, delete on public.tax_years to authenticated;
grant select on public.tax_year_history to authenticated;

alter table public.tax_years enable row level security;
alter table public.tax_year_history enable row level security;

create policy "Eigene Steuerjahre lesen" on public.tax_years
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Eigene Steuerjahre anlegen" on public.tax_years
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Eigene Steuerjahre ändern" on public.tax_years
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Eigene Steuerjahre löschen" on public.tax_years
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Eigenen Verlauf lesen" on public.tax_year_history
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on function public.tax_years_before_write() from public, anon, authenticated;

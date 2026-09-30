-- ============================================================================
--  Multi-Tenant: eine Datenbank, n Instanzen (Linktree-Tenants)
-- ----------------------------------------------------------------------------
--  Inhalt
--    * Tabelle public.tenants (id, name, domain) + Seed 'link-hub'
--    * Spalte tenant_id auf links, site_settings, user_roles (+ FK + Index)
--    * mandantenfaehige Unique-Constraints statt der bisherigen globalen
--    * Funktion public.has_tenant_role(user, role, tenant)  -> RLS-Durchsetzung
--    * mandantenfaehige RLS-Policies fuer die drei Tabellen
--    * Storage-Ordner <tenant_id>/<datei> mit tenant-spezifischen Policies
--    * Trigger handle_first_admin: erster Signup JE TENANT wird Admin
--    * Trigger handle_new_tenant: Default-site_settings fuer jeden neuen Tenant
--    * Funktion public.create_tenant(id, name, domain): neuen Tenant anlegen
--
--  ROLLE IST UEBERALL text
--    Bestands-Installationen haben user_roles.role als `text`; es gibt KEIN
--    Enum fuer die Rolle. Diese Migration legt deshalb keine Typen an und
--    erwartet keine - alle Rollen-Pruefungen laufen mit text-Parametern.
--    (Das gilt genauso fuer die Typ-Spalte von links: sie bleibt text.)
--
--  AUSROLL-REIHENFOLGE (wichtig!)
--    1. Diese Migration einspielen.
--    2. Den tenant-faehigen Code deployen (liest/schreibt mit tenant_id).
--    3. ERST DANN weitere Tenants anlegen/befuellen (supabase/scripts/
--       add_tenant.sql bzw. public.create_tenant()).
--    Grund: Der alte, noch deployte Code filtert nicht auf tenant_id und die
--    oeffentliche SELECT-Policy zeigt aktive Links ALLER Tenants. Werden
--    weitere Tenants zu frueh befuellt, erscheinen deren aktive Links
--    oeffentlich auf den schon deployten Instanzen.
--
--  Idempotent (IF NOT EXISTS / DROP ... IF EXISTS / ON CONFLICT) und innerhalb
--  einer Transaktion ausfuehrbar. Robuste Reihenfolge: erst ALLE Policies der
--  betroffenen Tabellen entfernen (die alten rufen has_role/has_tenant_role
--  auf), dann die Funktionen neu anlegen, dann die Policies neu. Kein
--  `drop ... cascade`, damit nichts still verschwindet.
--
--  Hinweis zu den DEFAULTs: tenant_id behaelt bewusst DEFAULT 'link-hub'.
--  Alter, noch deployter Code schreibt ohne tenant_id und landet damit weiter
--  korrekt in der Bestands-Instanz. Bestandszeilen bekommen ebenfalls
--  'link-hub' - es wird nichts geloescht.
-- ============================================================================

-- 1) Tenants -----------------------------------------------------------------
create table if not exists public.tenants (
  id         text primary key,
  name       text,
  domain     text unique,          -- nur informativ, keine Logik darauf
  created_at timestamptz not null default now()
);

alter table public.tenants enable row level security;

-- Nur die Bestands-Instanz wird geseedet. Weitere Tenants entstehen ueber
-- supabase/scripts/add_tenant.sql bzw. public.create_tenant().
insert into public.tenants (id, name) values
  ('link-hub', 'link-hub')
on conflict (id) do nothing;

drop policy if exists "Anyone can view tenants" on public.tenants;
create policy "Anyone can view tenants" on public.tenants
  for select using (true);

-- Grants explizit, damit die Policies unabhaengig von den Schema-Default-
-- Privileges der Instanz greifen.
grant select on public.tenants to anon, authenticated;

-- 2) tenant_id auf den fachlichen Tabellen ----------------------------------
-- Bestandszeilen erhalten durch den DEFAULT 'link-hub' (nichts wird geloescht).
alter table public.links
  add column if not exists tenant_id text not null default 'link-hub' references public.tenants(id);
alter table public.site_settings
  add column if not exists tenant_id text not null default 'link-hub' references public.tenants(id);
alter table public.user_roles
  add column if not exists tenant_id text not null default 'link-hub' references public.tenants(id);

-- Repo und Live-Installation gleichziehen: die Live-DB hat diese Spalte
-- bereits, in den Repo-Migrationen fehlt sie. Auf Bestands-DBs ein No-op.
alter table public.links
  add column if not exists target_date timestamptz;

-- Indizes fuer die mandantenfaehige Abfrage; site_settings ist durch den
-- Unique-Constraint (tenant_id, key) abgedeckt, user_roles nicht (dort fuehrt
-- der Unique-Constraint mit user_id).
create index if not exists links_tenant_id_sort_order_idx on public.links (tenant_id, sort_order);
create index if not exists user_roles_tenant_id_idx       on public.user_roles (tenant_id);

-- 3) Unique-Constraints entglobalisieren ------------------------------------
-- site_settings: UNIQUE(key) -> UNIQUE(tenant_id, key)
do $$
declare
  con  record;
  cols smallint[];
begin
  select array_agg(attnum order by attnum) into cols
    from pg_attribute
   where attrelid = 'public.site_settings'::regclass
     and attname in ('key');

  for con in
    select conname from pg_constraint
     where conrelid = 'public.site_settings'::regclass
       and contype = 'u'
       and conkey = cols
  loop
    execute format('alter table public.site_settings drop constraint %I', con.conname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.site_settings'::regclass
       and conname = 'site_settings_tenant_id_key_key'
  ) then
    alter table public.site_settings
      add constraint site_settings_tenant_id_key_key unique (tenant_id, key);
  end if;
end $$;

-- user_roles: UNIQUE(user_id, role) -> UNIQUE(user_id, role, tenant_id)
do $$
declare
  con  record;
  cols smallint[];
begin
  select array_agg(attnum order by attnum) into cols
    from pg_attribute
   where attrelid = 'public.user_roles'::regclass
     and attname in ('user_id', 'role');

  for con in
    select conname from pg_constraint
     where conrelid = 'public.user_roles'::regclass
       and contype = 'u'
       and conkey = cols
  loop
    execute format('alter table public.user_roles drop constraint %I', con.conname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.user_roles'::regclass
       and conname = 'user_roles_user_id_role_tenant_id_key'
  ) then
    alter table public.user_roles
      add constraint user_roles_user_id_role_tenant_id_key unique (user_id, role, tenant_id);
  end if;
end $$;

-- 4) Alte Policies entfernen - VOR den Funktionen ----------------------------
-- Die Live-DB wurde moeglicherweise per supabase/setup.sql statt per Migration
-- angelegt; deshalb alle Policies dieser drei Tabellen entfernen statt nur
-- einzelne Namen zu droppen. Reihenfolge ist Pflicht: die alten Policies rufen
-- has_role/has_tenant_role auf, solange sie existieren, laesst sich keine
-- dieser Funktionen ersetzen.
do $$
declare
  p record;
begin
  for p in
    select tablename, policyname
      from pg_policies
     where schemaname = 'public'
       and tablename in ('links', 'site_settings', 'user_roles')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Storage: nur die eigenen Upload-Policies entfernen - plus alle fremd
-- benannten Policies auf storage.objects, die auf die Rollen-Funktionen
-- verweisen (sonst haengen sie an den Funktionen aus Abschnitt 5). Fremde
-- Storage-Policies ohne Rollen-Bezug bleiben unangetastet.
do $$
declare
  p record;
begin
  for p in
    select policyname
      from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and (
         policyname in (
           'Anyone can view uploads',
           'Admins can upload files',
           'Admins can delete uploads'
         )
         or coalesce(qual, '') || ' ' || coalesce(with_check, '') ~ 'has_(tenant_)?role\('
       )
  loop
    execute format('drop policy if exists %I on storage.objects', p.policyname);
  end loop;
end $$;

-- 5) Rollen-Pruefung pro Tenant (Rolle als text) -----------------------------
-- Defensiv: alle alten Ueberladungen dieser beiden Funktionen entfernen
-- (z. B. eine fruehere Signatur mit Enum-Parameter). Zu diesem Zeitpunkt
-- haengt keine Policy mehr daran (siehe Abschnitt 4).
do $$
declare
  f record;
begin
  for f in
    select n.nspname,
           p.proname,
           pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('has_role', 'has_tenant_role')
  loop
    execute format('drop function if exists %I.%I(%s)', f.nspname, f.proname, f.args);
  end loop;
end $$;

-- has_role bleibt bestehen (alter Code nutzt sie weiter), Rolle als text.
create or replace function public.has_role(_user_id uuid, _role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
     where user_id = _user_id
       and role = _role
  );
$$;

create or replace function public.has_tenant_role(
  _user_id uuid,
  _role    text,
  _tenant  text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
     where user_id = _user_id
       and role = _role
       and tenant_id = _tenant
  );
$$;

grant execute on function public.has_role(uuid, text)
  to anon, authenticated;
grant execute on function public.has_tenant_role(uuid, text, text)
  to anon, authenticated;

-- 6) RLS-Policies fuer links / site_settings / user_roles -------------------
-- links ---------------------------------------------------------------------
create policy "Anyone can view active links" on public.links
  for select using (is_active = true);

create policy "Admins can view all links" on public.links
  for select to authenticated
  using (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

create policy "Admins can insert links" on public.links
  for insert to authenticated
  with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

-- USING und WITH CHECK: eine Zeile darf nicht in einen fremden Tenant
-- verschoben werden (tenant_id ist Teil des WITH CHECK).
create policy "Admins can update links" on public.links
  for update to authenticated
  using (public.has_tenant_role(auth.uid(), 'admin', tenant_id))
  with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

create policy "Admins can delete links" on public.links
  for delete to authenticated
  using (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

-- site_settings -------------------------------------------------------------
create policy "Anyone can view site settings" on public.site_settings
  for select using (true);

create policy "Admins can insert site settings" on public.site_settings
  for insert to authenticated
  with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

create policy "Admins can update site settings" on public.site_settings
  for update to authenticated
  using (public.has_tenant_role(auth.uid(), 'admin', tenant_id))
  with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

create policy "Admins can delete site settings" on public.site_settings
  for delete to authenticated
  using (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

-- user_roles ----------------------------------------------------------------
create policy "Users can view own roles" on public.user_roles
  for select to authenticated
  using (auth.uid() = user_id);

-- 7) Storage: Uploads liegen unter <tenant_id>/<datei> ----------------------
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do update set public = true;

-- Oeffentliches Lesen bleibt erhalten.
create policy "Anyone can view uploads" on storage.objects
  for select using (bucket_id = 'uploads');

create policy "Admins can upload files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'uploads'
    and public.has_tenant_role(auth.uid(), 'admin', (storage.foldername(name))[1])
  );

create policy "Admins can delete uploads" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'uploads'
    and (
      public.has_tenant_role(auth.uid(), 'admin', (storage.foldername(name))[1])
      -- Alt-Dateien ohne Ordner (Wurzel des Buckets) gehoeren der
      -- Bestands-Instanz.
      or (
        (storage.foldername(name))[1] is null
        and public.has_tenant_role(auth.uid(), 'admin', 'link-hub')
      )
    )
  );

-- 8) Trigger -----------------------------------------------------------------
-- 8a) Default-site_settings fuer jeden neuen Tenant
create or replace function public.handle_new_tenant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.site_settings (tenant_id, key, value) values
    (new.id, 'profile_name',  'Your Name'),
    (new.id, 'profile_bio',   'Your bio goes here'),
    (new.id, 'profile_image', 'https://picsum.photos/200/200')
  on conflict (tenant_id, key) do nothing;

  return new;
end;
$$;

drop trigger if exists on_tenant_created on public.tenants;
create trigger on_tenant_created
  after insert on public.tenants
  for each row execute function public.handle_new_tenant();

-- 8b) Erster Signup JE TENANT wird Admin
create or replace function public.handle_first_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant text;
begin
  v_tenant := coalesce(nullif(new.raw_user_meta_data ->> 'tenant_id', ''), 'link-hub');

  -- Unbekannter Tenant: nichts tun, der Signup darf nicht scheitern.
  if exists (select 1 from public.tenants where id = v_tenant)
     and not exists (
       select 1 from public.user_roles
        where tenant_id = v_tenant and role = 'admin'
     )
  then
    insert into public.user_roles (user_id, role, tenant_id)
    values (new.id, 'admin', v_tenant)
    on conflict (user_id, role, tenant_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_first_admin_assignment on auth.users;
create trigger on_first_admin_assignment
  after insert on auth.users
  for each row execute function public.handle_first_admin();

-- 9) Neuen Tenant anlegen ----------------------------------------------------
-- Nur service_role/postgres: der Aufruf legt ueber den Trigger on_tenant_created
-- automatisch die Default-site_settings an.
create or replace function public.create_tenant(
  _id     text,
  _name   text,
  _domain text default null
)
returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
begin
  insert into public.tenants (id, name, domain)
  values (_id, coalesce(_name, _id), _domain)
  on conflict (id) do nothing;

  select * into v_tenant from public.tenants where id = _id;
  return v_tenant;
end;
$$;

revoke all on function public.create_tenant(text, text, text) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.create_tenant(text, text, text) to service_role;
  end if;
end $$;

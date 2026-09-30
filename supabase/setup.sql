-- ============================================================================
--  BreFaK Links - komplettes Datenbank-Setup (multi-tenant)
-- ----------------------------------------------------------------------------
--  Einmalig im Supabase-Dashboard unter "SQL Editor" ausfuehren.
--  Legt alle Tabellen, Rollen-Logik (RLS), Trigger, Storage und Seed-Daten an.
--
--  Eine Datenbank traegt n Instanzen (Tenants). Bestands-Instanz ist
--  'link-hub'. Weitere Tenants werden nach dem Deploy des tenant-faehigen
--  Codes ueber supabase/scripts/add_tenant.sql bzw. public.create_tenant()
--  angelegt; deren Default-site_settings erzeugt der Trigger
--  on_tenant_created automatisch.
--
--  Der ERSTE Benutzer, der sich pro Tenant registriert, wird automatisch Admin
--  dieses Tenants (Trigger handle_first_admin); der Tenant kommt aus
--  raw_user_meta_data->>'tenant_id' (Fallback 'link-hub').
--  Danach in den Auth-Einstellungen "Allow new users to sign up" abschalten.
--
--  Idempotent und deckungsgleich mit
--  supabase/migrations/20260930000000_multi_tenant.sql (bringt auch eine
--  bestehende alte Installation auf denselben Stand).
-- ============================================================================

-- 1) Rollen und Typen ----------------------------------------------------------
-- Bewusst KEINE Enum-Typen: Bestands-Installationen haben user_roles.role und
-- links.type als `text`, und die Migration
-- supabase/migrations/20260930000000_multi_tenant.sql erwartet/erzeugt keine
-- Enum-Typen. Einspielen dieses Skripts und Upgrade einer Bestands-DB landen
-- damit auf demselben Schema.

-- 2) Tenants ------------------------------------------------------------------
create table if not exists public.tenants (
  id         text primary key,
  name       text,
  domain     text unique,          -- nur informativ, keine Logik darauf
  created_at timestamptz not null default now()
);

alter table public.tenants enable row level security;

insert into public.tenants (id, name) values
  ('link-hub', 'link-hub')
on conflict (id) do nothing;

drop policy if exists "Anyone can view tenants" on public.tenants;
create policy "Anyone can view tenants" on public.tenants
  for select using (true);

grant select on public.tenants to anon, authenticated;

-- 3) Tabellen -----------------------------------------------------------------
create table if not exists public.links (
  id          uuid not null default gen_random_uuid() primary key,
  title       text not null,
  subtitle    text,
  url         text,
  type        text not null default 'link',
  file_url    text,
  file_size   text,
  duration    text,
  target_date timestamptz,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  tenant_id   text not null default 'link-hub' references public.tenants(id)
);

create table if not exists public.site_settings (
  id         uuid not null default gen_random_uuid() primary key,
  key        text not null,
  value      text not null,
  updated_at timestamptz not null default now(),
  tenant_id  text not null default 'link-hub' references public.tenants(id),
  unique (tenant_id, key)
);

create table if not exists public.user_roles (
  id        uuid not null default gen_random_uuid() primary key,
  user_id   uuid references auth.users(id) on delete cascade not null,
  role      text not null,
  tenant_id text not null default 'link-hub' references public.tenants(id),
  unique (user_id, role, tenant_id)
);

-- Upgrade einer bestehenden Installation: fehlende tenant_id-Spalten ergaenzen
-- (Bestandszeilen landen durch den DEFAULT in 'link-hub', nichts wird geloescht)
alter table public.links
  add column if not exists tenant_id text not null default 'link-hub' references public.tenants(id);
alter table public.site_settings
  add column if not exists tenant_id text not null default 'link-hub' references public.tenants(id);
alter table public.user_roles
  add column if not exists tenant_id text not null default 'link-hub' references public.tenants(id);

create index if not exists links_tenant_id_sort_order_idx on public.links (tenant_id, sort_order);
create index if not exists user_roles_tenant_id_idx       on public.user_roles (tenant_id);

-- Alte, globale Unique-Constraints entfernen (idempotent, auf Neuinstallation
-- sind die Schleifen leer).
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
     where conrelid = 'public.site_settings'::regclass
       and conname = 'site_settings_tenant_id_key_key'
  ) then
    alter table public.site_settings
      add constraint site_settings_tenant_id_key_key unique (tenant_id, key);
  end if;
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

-- 4) Row Level Security aktivieren -------------------------------------------
alter table public.links         enable row level security;
alter table public.site_settings enable row level security;
alter table public.user_roles    enable row level security;

-- 5) Rollen-Pruefung (SECURITY DEFINER -> umgeht RLS sauber) ------------------
-- Erst alle Policies der drei Tabellen entfernen: alte Policies rufen
-- has_role/has_tenant_role auf und wuerden das Ersetzen der Funktionen
-- blockieren (Details siehe supabase/migrations/20260930000000_multi_tenant.sql).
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

-- Defensiv: alte Ueberladungen (z. B. mit Enum-Parameter aus frueheren
-- Staenden) entfernen, damit die Policies unten eindeutig aufloesen.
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

create or replace function public.has_role(_user_id uuid, _role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles where user_id = _user_id and role = _role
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

-- 6) updated_at automatisch pflegen ------------------------------------------
create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists update_links_updated_at on public.links;
create trigger update_links_updated_at
  before update on public.links
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_site_settings_updated_at on public.site_settings;
create trigger update_site_settings_updated_at
  before update on public.site_settings
  for each row execute function public.update_updated_at_column();

-- 7) Trigger ------------------------------------------------------------------
-- 7a) Default-site_settings fuer jeden neuen Tenant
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

-- 7b) Ersten registrierten Benutzer JE TENANT zum Admin machen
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

-- 8) Neuen Tenant anlegen -----------------------------------------------------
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

-- 9) Policies: links ----------------------------------------------------------
drop policy if exists "Anyone can view active links" on public.links;
create policy "Anyone can view active links" on public.links
  for select using (is_active = true);

drop policy if exists "Admins can view all links" on public.links;
create policy "Admins can view all links" on public.links
  for select to authenticated using (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

drop policy if exists "Admins can insert links" on public.links;
create policy "Admins can insert links" on public.links
  for insert to authenticated with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

drop policy if exists "Admins can update links" on public.links;
create policy "Admins can update links" on public.links
  for update to authenticated
  using (public.has_tenant_role(auth.uid(), 'admin', tenant_id))
  with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

drop policy if exists "Admins can delete links" on public.links;
create policy "Admins can delete links" on public.links
  for delete to authenticated using (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

-- 10) Policies: site_settings -------------------------------------------------
drop policy if exists "Anyone can view site settings" on public.site_settings;
create policy "Anyone can view site settings" on public.site_settings
  for select using (true);

drop policy if exists "Admins can insert site settings" on public.site_settings;
create policy "Admins can insert site settings" on public.site_settings
  for insert to authenticated with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

drop policy if exists "Admins can update site settings" on public.site_settings;
create policy "Admins can update site settings" on public.site_settings
  for update to authenticated
  using (public.has_tenant_role(auth.uid(), 'admin', tenant_id))
  with check (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

drop policy if exists "Admins can delete site settings" on public.site_settings;
create policy "Admins can delete site settings" on public.site_settings
  for delete to authenticated using (public.has_tenant_role(auth.uid(), 'admin', tenant_id));

-- 11) Policies: user_roles ----------------------------------------------------
drop policy if exists "Users can view own roles" on public.user_roles;
create policy "Users can view own roles" on public.user_roles
  for select to authenticated using (auth.uid() = user_id);

-- 12) Storage: oeffentlicher uploads-Bucket + Policies -----------------------
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do update set public = true;

-- Neue Uploads liegen unter <tenant_id>/<datei>.
drop policy if exists "Anyone can view uploads" on storage.objects;
create policy "Anyone can view uploads" on storage.objects
  for select using (bucket_id = 'uploads');

drop policy if exists "Admins can upload files" on storage.objects;
create policy "Admins can upload files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'uploads'
    and public.has_tenant_role(auth.uid(), 'admin', (storage.foldername(name))[1])
  );

drop policy if exists "Admins can delete uploads" on storage.objects;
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

-- 13) Seed: Profil-Grundeinstellungen der Bestands-Instanz -------------------
-- Neue Tenants erhalten ihre Defaults automatisch via on_tenant_created.
insert into public.site_settings (tenant_id, key, value) values
  ('link-hub', 'profile_name',  'Your Name'),
  ('link-hub', 'profile_bio',   'Your bio goes here'),
  ('link-hub', 'profile_image', 'https://picsum.photos/200/200')
on conflict (tenant_id, key) do nothing;

-- ============================================================================
--  BreFaK Links – komplettes Datenbank-Setup
-- ----------------------------------------------------------------------------
--  Einmalig im Supabase-Dashboard unter "SQL Editor" ausfuehren.
--  Legt alle Tabellen, Rollen-Logik (RLS), Trigger, Storage und Seed-Daten an.
--
--  Der ERSTE Benutzer, der sich registriert, wird automatisch Admin
--  (siehe Trigger handle_first_admin weiter unten).
--  Danach in den Auth-Einstellungen "Allow new users to sign up" abschalten.
-- ============================================================================

-- 1) Enum-Typen ---------------------------------------------------------------
do $$ begin
  if not exists (select 1 from pg_type where typname = 'link_type') then
    create type public.link_type as enum ('music', 'document', 'link', 'timer');
  end if;
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum ('admin', 'user');
  end if;
end $$;

-- 2) Tabellen -----------------------------------------------------------------
create table if not exists public.links (
  id          uuid not null default gen_random_uuid() primary key,
  title       text not null,
  subtitle    text,
  url         text,
  type        link_type not null default 'link',
  file_url    text,
  file_size   text,
  duration    text,
  target_date timestamptz,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.site_settings (
  id         uuid not null default gen_random_uuid() primary key,
  key        text not null unique,
  value      text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  id      uuid not null default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  role    app_role not null,
  unique (user_id, role)
);

-- 3) Row Level Security aktivieren -------------------------------------------
alter table public.links         enable row level security;
alter table public.site_settings enable row level security;
alter table public.user_roles    enable row level security;

-- 4) Rollen-Pruefung (SECURITY DEFINER -> umgeht RLS sauber) -----------------
create or replace function public.has_role(_user_id uuid, _role app_role)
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

-- 5) updated_at automatisch pflegen ------------------------------------------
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

-- 6) Ersten registrierten Benutzer automatisch zum Admin machen --------------
create or replace function public.handle_first_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role)
    values (new.id, 'admin')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_first_admin_assignment on auth.users;
create trigger on_first_admin_assignment
  after insert on auth.users
  for each row execute function public.handle_first_admin();

-- 7) Policies: links ----------------------------------------------------------
drop policy if exists "Anyone can view active links" on public.links;
create policy "Anyone can view active links" on public.links
  for select using (is_active = true);

drop policy if exists "Admins can view all links" on public.links;
create policy "Admins can view all links" on public.links
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can insert links" on public.links;
create policy "Admins can insert links" on public.links
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can update links" on public.links;
create policy "Admins can update links" on public.links
  for update to authenticated using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can delete links" on public.links;
create policy "Admins can delete links" on public.links
  for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

-- 8) Policies: site_settings --------------------------------------------------
drop policy if exists "Anyone can view site settings" on public.site_settings;
create policy "Anyone can view site settings" on public.site_settings
  for select using (true);

drop policy if exists "Admins can insert site settings" on public.site_settings;
create policy "Admins can insert site settings" on public.site_settings
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can update site settings" on public.site_settings;
create policy "Admins can update site settings" on public.site_settings
  for update to authenticated using (public.has_role(auth.uid(), 'admin'));

-- 9) Policies: user_roles -----------------------------------------------------
drop policy if exists "Users can view own roles" on public.user_roles;
create policy "Users can view own roles" on public.user_roles
  for select to authenticated using (auth.uid() = user_id);

-- 10) Storage: oeffentlicher uploads-Bucket + Policies -----------------------
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do update set public = true;

drop policy if exists "Anyone can view uploads" on storage.objects;
create policy "Anyone can view uploads" on storage.objects
  for select using (bucket_id = 'uploads');

drop policy if exists "Admins can upload files" on storage.objects;
create policy "Admins can upload files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'uploads' and public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can delete uploads" on storage.objects;
create policy "Admins can delete uploads" on storage.objects
  for delete to authenticated
  using (bucket_id = 'uploads' and public.has_role(auth.uid(), 'admin'));

-- 11) Seed: Profil-Grundeinstellungen ----------------------------------------
insert into public.site_settings (key, value) values
  ('profile_name',  'Your Name'),
  ('profile_bio',   'Your bio goes here'),
  ('profile_image', 'https://picsum.photos/200/200')
on conflict (key) do nothing;

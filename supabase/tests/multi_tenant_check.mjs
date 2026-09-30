#!/usr/bin/env node
/**
 * Lokaler Nachweis der Multi-Tenant-Migration - OHNE Zugriff auf die Live-DB.
 *
 * Getestet wird gegen PGlite (WASM-PostgreSQL) mit minimalen Supabase-Stubs
 * fuer auth (auth.users + auth.uid()), storage (buckets/objects/foldername)
 * und die Rollen anon/authenticated. RLS wird echt geprueft: die Abfragen
 * laufen als `authenticated` mit gesetztem request.jwt.claim.sub.
 *
 * Die Test-DB wird NICHT ueber die Repo-Migrationen aufgebaut, sondern ueber
 * eine Fixture, die den Ist-Zustand der Live-DB nachbildet: user_roles.role und
 * links.type sind `text` (keine Enum-Typen), links.target_date existiert, 8
 * Links, 3 site_settings, 1 Admin in user_roles. Damit laeuft der Test genau
 * gegen das Schema, an dem die Migration in der Live-DB abgebrochen ist.
 *
 * Szenarien:
 *   A1) Fixture OHNE has_role/handle_first_admin, Policies unter fremden Namen
 *       (ohne Rollen-Bezug) -> Migration 2x.
 *   A2) Fixture MIT vorhandenem has_role(uuid, text) + handle_first_admin und
 *       fremd benannten Policies, die has_role benutzen -> Migration 2x.
 *   A1/A2 enthalten beide den RLS-Isolationstest mit 3+ Tenants.
 *   B)  Neuinstallation: supabase/setup.sql auf leerer DB; die Spalten von
 *       links/site_settings/user_roles muessen identisch zu A1/A2 (+ Migration)
 *       sein; danach laeuft die Migration erneut fehlerfrei.
 *
 * Aufruf (PGlite liegt absichtlich NICHT im Repo):
 *   PGLITE_BASE=/pfad/mit/node_modules/package.json \
 *     node supabase/tests/multi_tenant_check.mjs
 *
 * Ohne PGLITE_BASE werden das Repo selbst und ein bekannter Scratch-Pfad
 * probiert. Exit-Code 0 = alle Pruefungen gruen.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const path_ = (...p) => path.join(repo, ...p);

// ---------------------------------------------------------------- PGlite laden
function loadPGlite() {
  const bases = [
    process.env.PGLITE_BASE,
    path.join(repo, 'package.json'),
    '/Users/verno/.hermes/profiles/umsetzer/cache/scratch/tenant-test/package.json',
  ].filter(Boolean);
  for (const base of bases) {
    try {
      const { PGlite } = createRequire(base)('@electric-sql/pglite');
      console.log(`# PGlite geladen aus: ${base}`);
      return PGlite;
    } catch (e) {
      if (e.code !== 'MODULE_NOT_FOUND') throw e;
    }
  }
  throw new Error('PGlite nicht gefunden - PGLITE_BASE auf ein Verzeichnis mit ' +
    'node_modules/@electric-sql/pglite setzen (npm i @electric-sql/pglite im Scratch).');
}
const PGlite = loadPGlite();

// ------------------------------------------------------------------- Ergebnisse
let checks = 0;
let failures = 0;
function check(name, cond, detail = '') {
  checks++;
  if (cond) console.log(`PASS  ${name}`);
  else {
    failures++;
    console.log(`FAIL  ${name}${detail ? '  ' + detail : ''}`);
  }
}
function eq(name, actual, expected) {
  check(`${name}  [${JSON.stringify(actual)} == ${JSON.stringify(expected)}]`,
    actual === expected, `  -> ist ${JSON.stringify(actual)}`);
}

// ---------------------------------------------------------------------- Stubs
const STUB_SQL = `
create role anon nologin;
create role authenticated nologin;

-- Supabase-Default-Privileges: neu angelegte Objekte im Schema public sind fuer
-- anon/authenticated automatisch freigegeben (RLS ist die eigentliche Sperre).
-- Damit prueft der Test das REVOKE auf create_tenant aus der Migration wirklich.
alter default privileges in schema public grant all on tables    to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;

create schema if not exists auth;
create schema if not exists storage;

create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now()
);

create or replace function auth.uid() returns uuid
  language sql stable as $fn$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $fn$;

create table storage.buckets (
  id         text primary key,
  name       text not null,
  public     boolean not null default false,
  created_at timestamptz not null default now()
);

create table storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text not null references storage.buckets(id),
  name       text,
  owner      uuid,
  created_at timestamptz not null default now()
);
alter table storage.objects enable row level security;

-- wie in Supabase: liefert alle Pfadsegmente ohne den Dateinamen
create or replace function storage.foldername(name text) returns text[]
  language plpgsql immutable as $fn$
  declare _parts text[];
  begin
    _parts := string_to_array(name, '/');
    return _parts[1:array_length(_parts, 1) - 1];
  end
  $fn$;
`;

// Rechte der Stub-Schemas (storage/auth gehoeren in Supabase nicht ins Schema
// public; die Default-Privileges oben decken nur public ab).
const GRANT_SQL = `
grant usage on schema public, auth, storage to anon, authenticated;
grant select, insert, update, delete on all tables in schema storage to anon, authenticated;
grant execute on all functions in schema auth    to anon, authenticated;
grant execute on all functions in schema storage to anon, authenticated;
`;

// ------------------------------------------------------- Fixture: Live-Ist-Zustand
/**
 * Bildet den Ist-Zustand der Live-Instanz nach, wie vom Nutzer geprueft:
 *   * user_roles.role und links.type sind text (KEINE Enum-Typen)
 *   * links.target_date existiert (steht in keiner Repo-Migration)
 *   * alte, globale Unique-Constraints auf site_settings(key) / user_roles(user_id, role)
 *   * 8 Links, 3 site_settings, 1 Admin in user_roles, 1 Alt-Upload
 * Variante 'a': ohne has_role/handle_first_admin, fremd benannte Policies ohne
 *               Rollen-Bezug.
 * Variante 'b': has_role(uuid, text) + globaler handle_first_admin existieren,
 *               die fremd benannten Policies benutzen has_role.
 */
function liveFixture(variant) {
  const withHasRole = variant === 'b';

  const functions = withHasRole
    ? `
create or replace function public.has_role(_user_id uuid, _role text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles where user_id = _user_id and role = _role
  );
$$;

create or replace function public.handle_first_admin()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_first_admin_assignment on auth.users;
create trigger on_first_admin_assignment
  after insert on auth.users for each row execute function public.handle_first_admin();`
    : '';

  const tablePolicies = withHasRole
    ? `
create policy "Legacy Link-Admins lesen" on public.links
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Legacy Link-Admins schreiben" on public.links
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Legacy Settings lesen" on public.site_settings
  for select using (true);
create policy "Legacy Settings verwalten" on public.site_settings
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));`
    : `
create policy "Legacy Link-Admins lesen" on public.links
  for select to authenticated using (auth.uid() is not null);
create policy "Legacy Link-Admins schreiben" on public.links
  for insert to authenticated with check (auth.uid() is not null);
create policy "Legacy Settings lesen" on public.site_settings
  for select using (true);
create policy "Legacy Settings verwalten" on public.site_settings
  for update to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);`;

  return `
-- ---------------------------------------------------------------- Basistabellen
create table public.links (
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
  updated_at  timestamptz not null default now()
);

create table public.site_settings (
  id         uuid not null default gen_random_uuid() primary key,
  key        text not null unique,
  value      text not null,
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id      uuid not null default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  role    text not null,
  unique (user_id, role)
);

alter table public.links         enable row level security;
alter table public.site_settings enable row level security;
alter table public.user_roles    enable row level security;

create or replace function public.update_updated_at_column()
returns trigger language plpgsql set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists update_links_updated_at on public.links;
create trigger update_links_updated_at
  before update on public.links for each row execute function public.update_updated_at_column();

drop trigger if exists update_site_settings_updated_at on public.site_settings;
create trigger update_site_settings_updated_at
  before update on public.site_settings for each row execute function public.update_updated_at_column();
${functions}

-- ------------------------------------------------------------------ Bestandsdaten
insert into public.links (title, type, is_active, sort_order, target_date) values
  ('lh aktiv 1',   'link',     true,  1, null),
  ('lh aktiv 2',   'music',    true,  2, timestamptz '2026-12-31 23:00:00+00'),
  ('lh inaktiv 3', 'link',     false, 3, null),
  ('lh doku 4',    'document', true,  4, null),
  ('lh timer 5',   'timer',    true,  5, timestamptz '2027-01-01 00:00:00+00'),
  ('lh aktiv 7',   'link',     true,  6, null),
  ('lh inaktiv 6', 'music',    false, 7, null),
  ('lh inaktiv 8', 'document', false, 8, null);

insert into public.site_settings (key, value) values
  ('profile_name',  'Your Name'),
  ('profile_bio',   'Your bio goes here'),
  ('profile_image', 'https://picsum.photos/200/200');

-- Admin der Bestands-Instanz. Reihenfolge: erst auth.users (FK), dann
-- user_roles - in Variante b legt der globale Alt-Trigger die Zeile ggf.
-- schon an, deshalb ON CONFLICT.
insert into auth.users (id, email) values
  ('${U.adminLH}', 'admin-lh@test.local');
insert into public.user_roles (user_id, role) values
  ('${U.adminLH}', 'admin')
on conflict do nothing;

insert into storage.buckets (id, name, public) values ('uploads', 'uploads', true)
on conflict (id) do update set public = true;
insert into storage.objects (bucket_id, name) values ('uploads', 'legacy-root.png');

create policy "Anyone can view uploads" on storage.objects
  for select using (bucket_id = 'uploads');
create policy "Admins can upload files" on storage.objects
  for insert to authenticated with check (bucket_id = 'uploads' and ${withHasRole ? "public.has_role(auth.uid(), 'admin')" : 'auth.uid() is not null'});
create policy "Admins can delete uploads" on storage.objects
  for delete to authenticated using (bucket_id = 'uploads' and ${withHasRole ? "public.has_role(auth.uid(), 'admin')" : 'auth.uid() is not null'});
${withHasRole ? `
-- Fremd benannte Storage-Policy MIT Rollen-Bezug: muss die Migration mit
-- entfernen, sonst haengt sie an has_role und blockiert das Ersetzen.
create policy "Legacy Storage verwalten" on storage.objects
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));` : ''}
${tablePolicies}
`;
}

// ------------------------------------------------------------------- Helfer
const NEW_MIGRATION = 'supabase/migrations/20260930000000_multi_tenant.sql';
const SETUP_SQL = 'supabase/setup.sql';

const sql = (rel) => readFileSync(path_(rel), 'utf8');

async function newDb() {
  const db = new PGlite();
  await db.exec(STUB_SQL);
  await db.exec(GRANT_SQL);
  return db;
}

/** Fuehrt SQL in einer Transaktion aus (beweist: Migration ist transaktionsfaehig). */
async function runTx(db, sqlText, label) {
  await db.transaction(async (tx) => { await tx.exec(sqlText); });
  console.log(`# ok: ${label}`);
}

async function scalar(db, q) {
  const r = await db.query(q);
  return r.rows[0] ? Object.values(r.rows[0])[0] : undefined;
}

async function list(db, q) {
  const r = await db.query(q);
  return r.rows.map((row) => Object.values(row)[0]);
}

/** Abfragen als Rolle; sub = request.jwt.claim.sub (auth.uid()). */
async function actAs(db, role, sub = null) {
  await db.exec('reset role');
  await db.exec(`select set_config('request.jwt.claim.sub', '${sub ?? ''}', false)`);
  await db.exec(`set role ${role}`);
}

async function expectError(label, fn, code = '42501') {
  try {
    await fn();
    check(`${label}  [verweigert]`, false, '-> KEIN Fehler, Zugriff war erlaubt');
  } catch (e) {
    check(`${label}  [verweigert, ${e.code}]`, e.code === code,
      `-> unerwarteter Code ${e.code}: ${String(e.message).split('\n')[0]}`);
  }
}

const U = {
  adminLH: '00000000-0000-4000-8000-000000000001',
  adminTB: '00000000-0000-4000-8000-000000000002',
  adminTC: '00000000-0000-4000-8000-000000000003',
  userLH:  '00000000-0000-4000-8000-000000000004',
  ersterLH:'00000000-0000-4000-8000-000000000005', // 2. Signup link-hub (kein Admin)
  unbek:   '00000000-0000-4000-8000-000000000006', // unbekannter Tenant
  ohneMeta:'00000000-0000-4000-8000-000000000007', // ohne tenant_id -> Fallback
  adminTD: '00000000-0000-4000-8000-000000000008',
};

const signup = (id, tenant) => tenant === null
  ? `insert into auth.users (id, email) values ('${id}', '${id}@test.local')`
  : `insert into auth.users (id, email, raw_user_meta_data)
     values ('${id}', '${id}@test.local', jsonb_build_object('tenant_id', '${tenant}'))`;

/** Spaltenbild von links/site_settings/user_roles (fuer setup.sql vs. Upgrade). */
async function columnsSnapshot(db) {
  const r = await db.query(`
    select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
      from information_schema.columns
     where table_schema = 'public'
       and table_name in ('links', 'site_settings', 'user_roles')
     order by table_name, ordinal_position`);
  return JSON.stringify(r.rows);
}

/** Muss-Zustand der Policies nach der Migration. */
const EXPECTED_POLICIES = {
  links: ['Admins can delete links', 'Admins can insert links', 'Admins can update links',
          'Admins can view all links', 'Anyone can view active links'],
  site_settings: ['Admins can delete site settings', 'Admins can insert site settings',
                  'Admins can update site settings', 'Anyone can view site settings'],
  user_roles: ['Users can view own roles'],
  storage: ['Admins can delete uploads', 'Admins can upload files', 'Anyone can view uploads'],
};

async function assertMigrated(db, prefix) {
  const pol = async (schema, table) => (await list(db, `
    select policyname from pg_policies
     where schemaname = '${schema}' and tablename = '${table}'
     order by policyname`)).join(' | ');

  eq(`${prefix}: Policies links`, await pol('public', 'links'), EXPECTED_POLICIES.links.join(' | '));
  eq(`${prefix}: Policies site_settings`, await pol('public', 'site_settings'), EXPECTED_POLICIES.site_settings.join(' | '));
  eq(`${prefix}: Policies user_roles`, await pol('public', 'user_roles'), EXPECTED_POLICIES.user_roles.join(' | '));
  eq(`${prefix}: Policies storage.objects`, await pol('storage', 'objects'), EXPECTED_POLICIES.storage.join(' | '));

  eq(`${prefix}: genau ein has_role(uuid, text)`, await scalar(db, `
    select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'has_role'`), 1);
  eq(`${prefix}: has_role Signatur text`, await scalar(db, `
    select oidvectortypes(p.proargtypes) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'has_role'`), 'uuid, text');
  eq(`${prefix}: genau ein has_tenant_role(uuid, text, text)`, await scalar(db, `
    select oidvectortypes(p.proargtypes) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'has_tenant_role'`), 'uuid, text, text');

  eq(`${prefix}: keine Enum-Typen angelegt`, await scalar(db, `
    select count(*) from pg_type where typname in ('link_type', 'app_role')`), 0);
}

// ============================================================================
//  Szenario A - Upgrade des Live-Ist-Zustands (zwei Fixture-Varianten)
// ============================================================================
async function scenarioA(variant) {
  const p = `A${variant}`;
  console.log(`\n=== Szenario ${p}: Upgrade des Live-Ist-Zustands (Fixture-Variante ${variant}) ===`);
  const db = await newDb();

  await runTx(db, liveFixture(variant), `Fixture ${variant} (Live-Ist-Zustand)`);

  // ---- Bestand vor der Migration ------------------------------------------
  const before = {
    links: await scalar(db, 'select count(*) from links'),
    active: await scalar(db, 'select count(*) from links where is_active'),
    settings: await scalar(db, 'select count(*) from site_settings'),
    roles: await scalar(db, 'select count(*) from user_roles'),
    objects: await scalar(db, 'select count(*) from storage.objects'),
    targetDates: JSON.stringify(await list(db, `select title || '|' || coalesce(target_date::text, '') from links order by title`)),
  };
  console.log('# Bestand vor der Migration:', JSON.stringify({ ...before, targetDates: undefined }));
  eq(`${p}: Bestand - links`, before.links, 8);
  eq(`${p}: Bestand - davon aktiv`, before.active, 5);
  eq(`${p}: Bestand - site_settings`, before.settings, 3);
  eq(`${p}: Bestand - user_roles`, before.roles, 1);
  eq(`${p}: Bestand - storage.objects`, before.objects, 1);
  eq(`${p}: keine Enum-Typen in der Fixture`, await scalar(db, `
    select count(*) from pg_type where typname in ('link_type', 'app_role')`), 0);

  // ---- neue Migration (1. Lauf) -------------------------------------------
  await runTx(db, sql(NEW_MIGRATION), 'Migration 20260930000000_multi_tenant.sql (1. Lauf)');

  eq(`${p}: Zeilenverlust? links`, await scalar(db, 'select count(*) from links'), before.links);
  eq(`${p}: Zeilenverlust? site_settings`, await scalar(db, 'select count(*) from site_settings'), before.settings);
  eq(`${p}: Zeilenverlust? user_roles`, await scalar(db, 'select count(*) from user_roles'), before.roles);
  eq(`${p}: Zeilenverlust? storage.objects`, await scalar(db, 'select count(*) from storage.objects'), before.objects);

  for (const t of ['links', 'site_settings', 'user_roles']) {
    eq(`${p}: ${t} ohne tenant_id`, await scalar(db, `select count(*) from public.${t} where tenant_id is null`), 0);
    eq(`${p}: ${t} Bestand in 'link-hub'`,
      await scalar(db, `select count(*) from public.${t} where tenant_id <> 'link-hub'`), 0);
  }
  eq(`${p}: target_date-Werte unveraendert`,
    JSON.stringify(await list(db, `select title || '|' || coalesce(target_date::text, '') from links order by title`)),
    before.targetDates);
  eq(`${p}: tenants nur geseedet mit link-hub`,
    await scalar(db, `select count(*) from public.tenants`), 1);
  eq(`${p}: tenants.link-hub vorhanden`,
    await scalar(db, `select count(*) from public.tenants where id = 'link-hub'`), 1);

  // FK / Index / Unique wie gefordert
  for (const t of ['links', 'site_settings', 'user_roles']) {
    eq(`${p}: FK tenant_id -> tenants (${t})`, await scalar(db, `
      select count(*) from pg_constraint c
       where c.conrelid = 'public.${t}'::regclass and c.contype = 'f'
         and c.confrelid = 'public.tenants'::regclass`), 1);
  }
  eq(`${p}: Index links (tenant_id, sort_order)`, await scalar(db, `
    select count(*) from pg_indexes
     where schemaname = 'public' and indexname = 'links_tenant_id_sort_order_idx'`), 1);
  eq(`${p}: Index user_roles (tenant_id)`, await scalar(db, `
    select count(*) from pg_indexes
     where schemaname = 'public' and indexname = 'user_roles_tenant_id_idx'`), 1);
  eq(`${p}: Unique site_settings (tenant_id, key)`, await scalar(db, `
    select count(*) from pg_constraint
     where conname = 'site_settings_tenant_id_key_key'`), 1);
  eq(`${p}: Unique user_roles (user_id, role, tenant_id)`, await scalar(db, `
    select count(*) from pg_constraint
     where conname = 'user_roles_user_id_role_tenant_id_key'`), 1);
  eq(`${p}: alte globale Uniques entfernt (site_settings/key)`, await scalar(db, `
    select count(*) from pg_indexes where schemaname = 'public'
      and tablename = 'site_settings' and indexdef like '%(key)%'`), 0);
  eq(`${p}: alte globale Uniques entfernt (user_roles/user_id, role)`, await scalar(db, `
    select count(*) from pg_indexes where schemaname = 'public'
      and tablename = 'user_roles' and indexdef like '%(user_id, role)%'`), 0);
  eq(`${p}: domain-Spalte vorhanden`, await scalar(db, `
    select count(*) from information_schema.columns
     where table_schema='public' and table_name='tenants' and column_name='domain'`), 1);
  eq(`${p}: target_date-Spalte vorhanden`, await scalar(db, `
    select count(*) from information_schema.columns
     where table_schema='public' and table_name='links' and column_name='target_date'
       and data_type = 'timestamp with time zone'`), 1);

  await assertMigrated(db, `${p} nach 1. Lauf`);

  // Snapshot fuer den Vergleich mit supabase/setup.sql (Szenario B)
  const columns = await columnsSnapshot(db);

  // ---- 2. Lauf der Migration (Idempotenz) ---------------------------------
  await runTx(db, sql(NEW_MIGRATION), 'Migration 20260930000000_multi_tenant.sql (2. Lauf / Idempotenz)');
  eq(`${p}: 2. Lauf - links unveraendert`, await scalar(db, 'select count(*) from links'), before.links);
  eq(`${p}: 2. Lauf - site_settings unveraendert`, await scalar(db, 'select count(*) from site_settings'), before.settings);
  eq(`${p}: 2. Lauf - user_roles unveraendert`, await scalar(db, 'select count(*) from user_roles'), before.roles);
  eq(`${p}: 2. Lauf - tenants unveraendert`, await scalar(db, 'select count(*) from tenants'), 1);
  eq(`${p}: 2. Lauf - target_date unveraendert`,
    JSON.stringify(await list(db, `select title || '|' || coalesce(target_date::text, '') from links order by title`)),
    before.targetDates);
  await assertMigrated(db, `${p} nach 2. Lauf`);

  // ---- neue Tenants ohne Migration anlegen --------------------------------
  await db.exec(`select public.create_tenant('t-b', 'Team B', 'b.example.test')`);
  await db.exec(`insert into public.tenants (id, name) values ('t-c', 'Team C') on conflict (id) do nothing`);

  eq(`${p}: 3 Tenants vorhanden`, await scalar(db, `select count(*) from public.tenants`), 3);
  eq(`${p}: domain von t-b`, await scalar(db, `select domain from public.tenants where id='t-b'`), 'b.example.test');
  eq(`${p}: Default-Settings t-b (Trigger)`, await scalar(db, `
    select count(*) from public.site_settings where tenant_id = 't-b'`), 3);
  eq(`${p}: Default-Settings t-c (Trigger)`, await scalar(db, `
    select count(*) from public.site_settings where tenant_id = 't-c'`), 3);
  eq(`${p}: Settings gesamt (3 + 3 + 3)`, await scalar(db, 'select count(*) from site_settings'), 9);
  eq(`${p}: doppeltes create_tenant ist idempotent`,
    await scalar(db, `select (public.create_tenant('t-b', 'Team B', 'b.example.test')).id`), 't-b');
  eq(`${p}: weiterhin 3 Tenants`, await scalar(db, `select count(*) from public.tenants`), 3);

  // ---- Links der Tenants B/C (nur t-c hat einen aktiven Link) -------------
  await db.exec(`
    insert into public.links (title, type, is_active, sort_order, tenant_id) values
      ('tb inaktiv 1', 'link', false, 1, 't-b'),
      ('tb inaktiv 2', 'link', false, 2, 't-b'),
      ('tc aktiv 1',   'link', true,  1, 't-c'),
      ('tc inaktiv 2', 'link', false, 2, 't-c');
  `);
  eq(`${p}: Links gesamt`, await scalar(db, 'select count(*) from links'), 12);
  eq(`${p}: aktive Links gesamt`, await scalar(db, 'select count(*) from links where is_active'), 6);

  // ---- Signups: erster je Tenant wird Admin -------------------------------
  await db.exec(signup(U.adminTB, 't-b'));
  await db.exec(signup(U.adminTC, 't-c'));
  await db.exec(signup(U.ersterLH, 'link-hub'));   // link-hub hat schon einen Admin
  await db.exec(signup(U.unbek, 't-gibt-es-nicht'));
  await db.exec(signup(U.ohneMeta, null));         // Fallback link-hub, Admin existiert

  eq(`${p}: Trigger - t-b Admin gesetzt`, await scalar(db, `
    select count(*) from public.user_roles
     where user_id = '${U.adminTB}' and role = 'admin' and tenant_id = 't-b'`), 1);
  eq(`${p}: Trigger - t-c Admin gesetzt`, await scalar(db, `
    select count(*) from public.user_roles
     where user_id = '${U.adminTC}' and role = 'admin' and tenant_id = 't-c'`), 1);
  eq(`${p}: Trigger - kein 2. link-hub-Admin`, await scalar(db, `
    select count(*) from public.user_roles where user_id = '${U.ersterLH}'`), 0);
  eq(`${p}: Trigger - unbekannter Tenant ohne Fehler/Eintrag`, await scalar(db, `
    select count(*) from public.user_roles where user_id = '${U.unbek}'`), 0);
  eq(`${p}: Trigger - Signup ohne tenant_id ohne Admin-Eintrag (Fallback)`, await scalar(db, `
    select count(*) from public.user_roles where user_id = '${U.ohneMeta}'`), 0);
  eq(`${p}: user_roles gesamt`, await scalar(db, 'select count(*) from user_roles'), 3);

  // ========================================================================
  //  RLS - oeffentlich (anon)
  // ========================================================================
  console.log(`\n--- ${p} RLS als anon ---`);
  await actAs(db, 'anon');
  eq(`${p} anon: sieht nur aktive Links (5 link-hub + 1 t-c)`, await scalar(db, 'select count(*) from links'), 6);
  eq(`${p} anon: sieht Settings aller Tenants`, await scalar(db, 'select count(*) from site_settings'), 9);
  eq(`${p} anon: sieht tenants`, await scalar(db, 'select count(*) from tenants'), 3);
  eq(`${p} anon: sieht keine user_roles`, await scalar(db, 'select count(*) from user_roles'), 0);
  eq(`${p} anon: sieht Uploads`, await scalar(db, 'select count(*) from storage.objects'), 1);
  await expectError(`${p} anon: insert links`, () =>
    db.query(`insert into public.links (title) values ('anon-hack')`));
  await expectError(`${p} anon: insert site_settings`, () =>
    db.query(`insert into public.site_settings (key, value) values ('anon','x')`));
  await expectError(`${p} anon: insert storage`, () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','link-hub/anon.png')`));
  await expectError(`${p} anon: create_tenant`, () =>
    db.query(`select public.create_tenant('evil','Evil')`));

  // ========================================================================
  //  RLS - Admin von link-hub (Instanz 1 gegen B und C)
  // ========================================================================
  console.log(`\n--- ${p} RLS als Admin von link-hub ---`);
  await actAs(db, 'authenticated', U.adminLH);
  eq(`${p} lh-Admin: sieht eigene 8 + oeffentlichen aktiven t-c-Link`, await scalar(db, 'select count(*) from links'), 9);
  eq(`${p} lh-Admin: sieht keine Links von t-b`, await scalar(db, `select count(*) from links where tenant_id = 't-b'`), 0);
  eq(`${p} lh-Admin: sieht keinen inaktiven t-c-Link`, await scalar(db, `
    select count(*) from links where tenant_id = 't-c' and is_active = false`), 0);
  eq(`${p} lh-Admin: sieht eigene Links vollstaendig`, await scalar(db, `
    select count(*) from links where tenant_id = 'link-hub'`), 8);
  eq(`${p} lh-Admin: UPDATE fremder Zeilen trifft nichts`,
    await scalar(db, `with u as (update public.links set title = 'hack' where tenant_id = 't-b' returning 1)
                       select count(*) from u`), 0);
  eq(`${p} lh-Admin: UPDATE in fremden Tenant (Zeile verschieben) trifft nichts`,
    await scalar(db, `with u as (update public.links set tenant_id = 'link-hub' where tenant_id = 't-c' returning 1)
                       select count(*) from u`), 0);
  eq(`${p} lh-Admin: DELETE fremder Zeilen trifft nichts`,
    await scalar(db, `with d as (delete from public.links where tenant_id = 't-b' returning 1)
                       select count(*) from d`), 0);
  await expectError(`${p} lh-Admin: INSERT in fremden Tenant`, () =>
    db.query(`insert into public.links (title, tenant_id) values ('fremd', 't-b')`));
  eq(`${p} lh-Admin: INSERT ohne tenant_id -> DEFAULT link-hub`,
    await scalar(db, `with i as (insert into public.links (title) values ('neu ohne tenant_id') returning tenant_id)
                       select tenant_id from i`), 'link-hub');
  eq(`${p} lh-Admin: UPDATE eigener Zeile`, await scalar(db, `
    with u as (update public.links set title = 'eigen geaendert' where tenant_id = 'link-hub' and sort_order = 1 returning 1)
    select count(*) from u`), 1);
  eq(`${p} lh-Admin: Settings fremder Tenant unveraendert`,
    await scalar(db, `with u as (update public.site_settings set value = 'hack' where tenant_id = 't-b' returning 1)
                       select count(*) from u`), 0);
  eq(`${p} lh-Admin: eigene Settings aenderbar`,
    await scalar(db, `with u as (update public.site_settings set value = 'Eigenes Profil'
                                  where tenant_id = 'link-hub' and key = 'profile_name' returning 1)
                       select count(*) from u`), 1);
  await expectError(`${p} lh-Admin: INSERT Settings in fremden Tenant`, () =>
    db.query(`insert into public.site_settings (tenant_id, key, value) values ('t-b','x','y')`));
  eq(`${p} lh-Admin: DELETE fremder Settings trifft nichts`,
    await scalar(db, `with d as (delete from public.site_settings where tenant_id = 't-b' returning 1)
                       select count(*) from d`), 0);
  eq(`${p} lh-Admin: sieht nur eigene user_roles-Zeile`, await scalar(db, 'select count(*) from user_roles'), 1);
  eq(`${p} lh-Admin: has_tenant_role(admin,t-b) ist false`,
    await scalar(db, `select public.has_tenant_role('${U.adminLH}', 'admin', 't-b')`), false);
  eq(`${p} lh-Admin: has_tenant_role(admin,link-hub) ist true`,
    await scalar(db, `select public.has_tenant_role('${U.adminLH}', 'admin', 'link-hub')`), true);
  eq(`${p} lh-Admin: has_role(admin) ist true`,
    await scalar(db, `select public.has_role('${U.adminLH}', 'admin')`), true);
  await expectError(`${p} lh-Admin: create_tenant`, () =>
    db.query(`select public.create_tenant('evil','Evil')`));

  // ---- Storage: link-hub-Admin --------------------------------------------
  console.log(`\n--- ${p} Storage-Policies ---`);
  await expectError(`${p} lh-Admin: Upload in fremden Ordner (t-b)`, () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','t-b/x.png')`));
  eq(`${p} lh-Admin: Upload in eigenen Ordner`,
    await scalar(db, `with i as (insert into storage.objects (bucket_id, name) values ('uploads','link-hub/new.png') returning 1)
                       select count(*) from i`), 1);
  await expectError(`${p} lh-Admin: Upload in die Wurzel`, () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','wurzel.png')`));

  // ========================================================================
  //  RLS - Admin von t-b (Instanz B gegen A und C)
  // ========================================================================
  console.log(`\n--- ${p} RLS als Admin von t-b ---`);
  await actAs(db, 'authenticated', U.adminTB);
  eq(`${p} b-Admin: sieht eigene 2 + oeffentliche aktive (6 link-hub + 1 t-c)`,
    await scalar(db, 'select count(*) from links'), 9);
  eq(`${p} b-Admin: sieht keine link-hub-Links ausser oeffentlichen aktiven`,
    await scalar(db, `select count(*) from links where tenant_id = 'link-hub' and is_active = false`), 0);
  eq(`${p} b-Admin: sieht keinen inaktiven t-c-Link`,
    await scalar(db, `select count(*) from links where tenant_id = 't-c' and is_active = false`), 0);
  eq(`${p} b-Admin: DELETE fremder Zeilen trifft nichts`,
    await scalar(db, `with d as (delete from public.links where tenant_id = 'link-hub' returning 1)
                       select count(*) from d`), 0);
  await expectError(`${p} b-Admin: INSERT Settings in fremden Tenant`, () =>
    db.query(`insert into public.site_settings (tenant_id, key, value) values ('link-hub','x','y')`));
  eq(`${p} b-Admin: UPDATE Settings von link-hub trifft nichts`,
    await scalar(db, `with u as (update public.site_settings set value = 'hack' where tenant_id = 'link-hub' returning 1)
                       select count(*) from u`), 0);
  eq(`${p} b-Admin: sieht nur eigene user_roles-Zeile`, await scalar(db, 'select count(*) from user_roles'), 1);
  await expectError(`${p} b-Admin: Upload in link-hub-Ordner`, () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','link-hub/z.png')`));
  eq(`${p} b-Admin: Upload in eigenen Ordner`,
    await scalar(db, `with i as (insert into storage.objects (bucket_id, name) values ('uploads','t-b/y.png') returning 1)
                       select count(*) from i`), 1);
  eq(`${p} b-Admin: loescht Alt-Datei in der Wurzel NICHT`,
    await scalar(db, `with d as (delete from storage.objects where name = 'legacy-root.png' returning 1)
                       select count(*) from d`), 0);

  // ---- Storage: link-hub-Admin raeumt auf ---------------------------------
  await actAs(db, 'authenticated', U.adminLH);
  eq(`${p} lh-Admin: loescht Alt-Datei in der Wurzel`,
    await scalar(db, `with d as (delete from storage.objects where name = 'legacy-root.png' returning 1)
                       select count(*) from d`), 1);
  eq(`${p} lh-Admin: loescht NICHT aus dem t-b-Ordner`,
    await scalar(db, `with d as (delete from storage.objects where name = 't-b/y.png' returning 1)
                       select count(*) from d`), 0);
  await actAs(db, 'authenticated', U.adminTB);
  eq(`${p} b-Admin: loescht eigene Uploads`,
    await scalar(db, `with d as (delete from storage.objects where name = 't-b/y.png' returning 1)
                       select count(*) from d`), 1);
  await actAs(db, 'postgres');
  eq(`${p}: Storage gesamt nach Aufraeumen`, await scalar(db, 'select count(*) from storage.objects'), 1);
  eq(`${p}: Links gesamt (12 + 1 neuer)`, await scalar(db, 'select count(*) from links'), 13);
  eq(`${p}: user_roles gesamt`, await scalar(db, 'select count(*) from user_roles'), 3);

  // ========================================================================
  //  Weiterer Tenant ohne Migration (Skalierung) - 4. Tenant
  // ========================================================================
  console.log(`\n--- ${p}: 4. Tenant ohne Schema-Aenderung ---`);
  await db.exec(`select public.create_tenant('t-d', 'Team D', null)`);
  eq(`${p}: 4. Tenant angelegt`, await scalar(db, `select count(*) from public.tenants`), 4);
  eq(`${p}: 4. Tenant Default-Settings`, await scalar(db, `
    select count(*) from public.site_settings where tenant_id = 't-d'`), 3);
  await db.exec(signup(U.adminTD, 't-d'));
  eq(`${p}: 4. Tenant: erster Signup ist Admin`, await scalar(db, `
    select count(*) from public.user_roles
     where user_id = '${U.adminTD}' and role = 'admin' and tenant_id = 't-d'`), 1);
  await actAs(db, 'authenticated', U.adminTD);
  eq(`${p} d-Admin: sieht nur oeffentliche aktive Links (5 link-hub + 1 neuer + 1 t-c)`,
    await scalar(db, 'select count(*) from links'), 7);
  eq(`${p} d-Admin: DELETE fremder Zeilen trifft nichts`,
    await scalar(db, `with d as (delete from public.links where tenant_id = 't-c' returning 1)
                       select count(*) from d`), 0);

  await actAs(db, 'postgres');
  return columns;
}

// ============================================================================
//  Szenario B - Neuinstallation ueber supabase/setup.sql
// ============================================================================
async function scenarioB(expectedColumns) {
  console.log('\n=== Szenario B: Neuinstallation via supabase/setup.sql ===');
  const db = await newDb();

  await runTx(db, sql(SETUP_SQL), 'supabase/setup.sql (frisch)');

  eq('B: setup.sql legt keine Enum-Typen an', await scalar(db, `
    select count(*) from pg_type where typname in ('link_type', 'app_role')`), 0);
  eq('B: tenants nur link-hub', await scalar(db, 'select count(*) from tenants'), 1);
  eq('B: Settings link-hub', await scalar(db, `select count(*) from site_settings where tenant_id='link-hub'`), 3);
  for (const t of ['links', 'site_settings', 'user_roles']) {
    eq(`B: ${t}.tenant_id NOT NULL`,
      await scalar(db, `select is_nullable from information_schema.columns
                         where table_schema='public' and table_name='${t}' and column_name='tenant_id'`), 'NO');
    eq(`B: ${t} FK auf tenants`, await scalar(db, `
      select count(*) from pg_constraint c
       where c.conrelid = 'public.${t}'::regclass and c.contype = 'f'
         and c.confrelid = 'public.tenants'::regclass`), 1);
  }
  eq('B: Unique site_settings', await scalar(db, `
    select count(*) from pg_constraint where conname = 'site_settings_tenant_id_key_key'`), 1);
  eq('B: Unique user_roles', await scalar(db, `
    select count(*) from pg_constraint where conname = 'user_roles_user_id_role_tenant_id_key'`), 1);

  // Dieselben Spalten wie "Bestands-DB + Migration" (Szenario A)
  check('B: Spalten identisch zu Bestands-DB + Migration (links/site_settings/user_roles)',
    await columnsSnapshot(db) === expectedColumns,
    `\n  setup.sql:      ${await columnsSnapshot(db)}\n  Bestand+Migr.:  ${expectedColumns}`);

  await assertMigrated(db, 'B nach setup.sql');

  // Neue Migration danach: muss fehlerfrei durchlaufen (idempotent)
  await runTx(db, sql(NEW_MIGRATION), 'Migration 20260930000000 erneut nach setup.sql');
  eq('B: danach weiterhin 1 Tenant', await scalar(db, 'select count(*) from tenants'), 1);
  eq('B: danach weiterhin 3 Settings', await scalar(db, 'select count(*) from site_settings'), 3);
  await assertMigrated(db, 'B nach Migration');
  check('B: Spalten nach Migration unveraendert',
    await columnsSnapshot(db) === expectedColumns);

  // Neuer Tenant + Isolation (Kurzcheck)
  await db.exec(`select public.create_tenant('t-b', 'Team B', 'b.example.test')`);
  eq('B: Tenant + Defaults', await scalar(db, `select count(*) from site_settings where tenant_id='t-b'`), 3);

  await db.exec(`
    insert into public.links (title, type, is_active, sort_order) values
      ('lh inaktiv', 'link', false, 1), ('lh aktiv', 'link', true, 2);
  `);
  await db.exec(`insert into public.links (title, type, is_active, tenant_id) values ('tb inaktiv','link',false,'t-b')`);
  await db.exec(signup(U.adminLH, null));
  await db.exec(signup(U.adminTB, 't-b'));
  eq('B: lh-Admin gesetzt', await scalar(db, `
    select count(*) from user_roles where user_id='${U.adminLH}' and tenant_id='link-hub' and role='admin'`), 1);
  eq('B: tb-Admin gesetzt', await scalar(db, `
    select count(*) from user_roles where user_id='${U.adminTB}' and tenant_id='t-b' and role='admin'`), 1);

  await actAs(db, 'authenticated', U.adminLH);
  eq('B: lh-Admin sieht 2 eigene + 0 fremde (tb inaktiv)',
    await scalar(db, 'select count(*) from links'), 2);
  eq('B: lh-Admin kann tb-Admin-Rolle nicht sehen', await scalar(db, `
    select count(*) from user_roles where tenant_id = 't-b'`), 0);
  await expectError('B: lh-Admin INSERT in t-b', () =>
    db.query(`insert into public.links (title, tenant_id) values ('x','t-b')`));

  await actAs(db, 'postgres');
}

// ============================================================================
const start = Date.now();
const columnsA = await scenarioA('a');   // ohne has_role/handle_first_admin
const columnsB = await scenarioA('b');   // mit has_role(uuid, text) + Alt-Policies
check('A a/b: identisches Spaltenbild nach der Migration', columnsA === columnsB,
  `\n  a: ${columnsA}\n  b: ${columnsB}`);
await scenarioB(columnsA);

console.log(`\n=== ${checks - failures}/${checks} Pruefungen OK, ${failures} Fehler (${Date.now() - start} ms) ===`);
process.exit(failures === 0 ? 0 : 1);

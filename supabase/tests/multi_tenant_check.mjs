#!/usr/bin/env node
/**
 * Lokaler Nachweis der Multi-Tenant-Migration - OHNE Zugriff auf die Live-DB.
 *
 * Getestet wird gegen PGlite (WASM-PostgreSQL) mit minimalen Supabase-Stubs
 * fuer auth (auth.users + auth.uid()), storage (buckets/objects/foldername)
 * und die Rollen anon/authenticated. RLS wird echt geprueft: die Abfragen
 * laufen als `authenticated` mit gesetztem request.jwt.claim.sub.
 *
 * Zwei Szenarien:
 *   A) Upgrade: die vier Bestands-Migrationen der Reihe nach, dann
 *      Bestandsdaten, dann die neue Multi-Tenant-Migration - plus 2. Lauf
 *      der neuen Migration (Idempotenz).
 *   B) Neuinstallation: supabase/setup.sql frisch einspielen, danach die neue
 *      Migration erneut (muss fehlerfrei durchlaufen).
 *
 * Aufruf (PGlite liegt absichtlich NICHT im Repo):
 *   PGLITE_BASE=/pfad/mit/node_modules/package.json \
 *     node supabase/tests/multi_tenant_check.mjs
 *
 * Ohne PGLITE_BASE werden das Repo selbst und ein bekannter Scratch-Pfad
 * probiert. Exit-Code 0 = alle Pruefungen gruen.
 */
import { readFileSync, existsSync } from 'node:fs';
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

// ------------------------------------------------------------------- Helfer
const MIGRATIONS = [
  'supabase/migrations/20260411102726_26db125e-8912-4f2c-a6a0-03edaf781ae0.sql',
  'supabase/migrations/20260412141147_49bffd71-2d33-452a-abec-59a0becfe8a1.sql',
  'supabase/migrations/20260414164412_add_timer_link_type.sql',
  'supabase/migrations/20260513000000_ensure_uploads_bucket_public.sql',
];
const NEW_MIGRATION = 'supabase/migrations/20260930000000_multi_tenant.sql';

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

/** Abfragen als Rolle; sub = request.jwt.claim.sub (auth.uid()). */
async function actAs(db, role, sub = null) {
  await db.exec('reset role');
  await db.exec(`select set_config('request.jwt.claim.sub', '${sub ?? ''}', false)`);
  await db.exec(`set role ${role}`);
}

async function rows(db, q) {
  const r = await db.query(q);
  return r.affectedRows !== undefined && r.rows.length === 0 ? r.affectedRows : r.rows.length;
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

// ============================================================================
//  Szenario A - Upgrade einer bestehenden Datenbank
// ============================================================================
async function scenarioA() {
  console.log('\n=== Szenario A: Upgrade (Bestands-Migrationen + Daten + neue Migration) ===');
  const db = await newDb();

  for (const m of MIGRATIONS) await runTx(db, sql(m), `Migration ${path.basename(m)}`);

  // ---- Bestandsdaten (noch ohne tenant_id) ---------------------------------
  await db.exec(`
    insert into public.links (title, type, is_active, sort_order) values
      ('lh aktiv 1',  'link',  true,  1),
      ('lh aktiv 2',  'music', true,  2),
      ('lh inaktiv 3','link',  false, 3);

    insert into storage.objects (bucket_id, name) values ('uploads', 'legacy-root.png');
  `);
  await db.exec(signup(U.adminLH, null));        // erster Signup -> alter Trigger: Admin
  await db.exec(signup(U.userLH, null));
  await db.exec(`insert into public.user_roles (user_id, role) values ('${U.userLH}', 'user')`);

  const before = {
    links: await scalar(db, 'select count(*) from links'),
    settings: await scalar(db, 'select count(*) from site_settings'),
    roles: await scalar(db, 'select count(*) from user_roles'),
    objects: await scalar(db, 'select count(*) from storage.objects'),
  };
  console.log('# Bestand vor der Migration:', JSON.stringify(before));
  eq('A: Bestand - links', before.links, 3);
  eq('A: Bestand - site_settings', before.settings, 3);
  eq('A: Bestand - user_roles', before.roles, 2);
  eq('A: Bestand - storage.objects', before.objects, 1);

  // ---- neue Migration (1. Lauf) -------------------------------------------
  await runTx(db, sql(NEW_MIGRATION), 'Migration 20260930000000_multi_tenant.sql (1. Lauf)');

  eq('A: Zeilenverlust? links', await scalar(db, 'select count(*) from links'), before.links);
  eq('A: Zeilenverlust? site_settings', await scalar(db, 'select count(*) from site_settings'), before.settings);
  eq('A: Zeilenverlust? user_roles', await scalar(db, 'select count(*) from user_roles'), before.roles);
  eq('A: Zeilenverlust? storage.objects', await scalar(db, 'select count(*) from storage.objects'), before.objects);

  for (const t of ['links', 'site_settings', 'user_roles']) {
    eq(`A: ${t} ohne tenant_id`, await scalar(db, `select count(*) from public.${t} where tenant_id is null`), 0);
    eq(`A: ${t} Bestand in 'link-hub'`,
      await scalar(db, `select count(*) from public.${t} where tenant_id <> 'link-hub'`), 0);
  }
  eq('A: tenants nur geseedet mit link-hub',
    await scalar(db, `select count(*) from public.tenants`), 1);
  eq('A: tenants.link-hub vorhanden',
    await scalar(db, `select count(*) from public.tenants where id = 'link-hub'`), 1);

  // FK / Index / Unique wie gefordert
  eq('A: FK tenant_id -> tenants (links)', await scalar(db, `
    select count(*) from pg_constraint c
     where c.conrelid = 'public.links'::regclass and c.contype = 'f'
       and c.confrelid = 'public.tenants'::regclass`), 1);
  eq('A: FK tenant_id -> tenants (site_settings)', await scalar(db, `
    select count(*) from pg_constraint c
     where c.conrelid = 'public.site_settings'::regclass and c.contype = 'f'
       and c.confrelid = 'public.tenants'::regclass`), 1);
  eq('A: FK tenant_id -> tenants (user_roles)', await scalar(db, `
    select count(*) from pg_constraint c
     where c.conrelid = 'public.user_roles'::regclass and c.contype = 'f'
       and c.confrelid = 'public.tenants'::regclass`), 1);
  eq('A: Index links (tenant_id, sort_order)', await scalar(db, `
    select count(*) from pg_indexes
     where schemaname = 'public' and indexname = 'links_tenant_id_sort_order_idx'`), 1);
  eq('A: Index user_roles (tenant_id)', await scalar(db, `
    select count(*) from pg_indexes
     where schemaname = 'public' and indexname = 'user_roles_tenant_id_idx'`), 1);
  eq('A: Unique site_settings (tenant_id, key)', await scalar(db, `
    select count(*) from pg_constraint
     where conname = 'site_settings_tenant_id_key_key'`), 1);
  eq('A: Unique user_roles (user_id, role, tenant_id)', await scalar(db, `
    select count(*) from pg_constraint
     where conname = 'user_roles_user_id_role_tenant_id_key'`), 1);
  eq('A: alter has_role existiert weiter',
    await scalar(db, `select count(*) from pg_proc where proname = 'has_role' and pronamespace = 'public'::regnamespace`), 1);
  eq('A: domain-Spalte vorhanden',
    await scalar(db, `select count(*) from information_schema.columns
                       where table_schema='public' and table_name='tenants' and column_name='domain'`), 1);

  // ---- 2. Lauf der Migration (Idempotenz) ---------------------------------
  await runTx(db, sql(NEW_MIGRATION), 'Migration 20260930000000_multi_tenant.sql (2. Lauf / Idempotenz)');
  eq('A: 2. Lauf - links unveraendert', await scalar(db, 'select count(*) from links'), before.links);
  eq('A: 2. Lauf - user_roles unveraendert', await scalar(db, 'select count(*) from user_roles'), before.roles);
  eq('A: 2. Lauf - tenants unveraendert', await scalar(db, 'select count(*) from tenants'), 1);

  // ---- neue Tenants ohne Migration anlegen --------------------------------
  await db.exec(`select public.create_tenant('t-b', 'Team B', 'b.example.test')`);
  await db.exec(`insert into public.tenants (id, name) values ('t-c', 'Team C') on conflict (id) do nothing`);

  eq('A: 3 Tenants vorhanden', await scalar(db, `select count(*) from public.tenants`), 3);
  eq('A: domain von t-b', await scalar(db, `select domain from public.tenants where id='t-b'`), 'b.example.test');
  eq('A: Default-Settings t-b (Trigger)', await scalar(db, `
    select count(*) from public.site_settings where tenant_id = 't-b'`), 3);
  eq('A: Default-Settings t-c (Trigger)', await scalar(db, `
    select count(*) from public.site_settings where tenant_id = 't-c'`), 3);
  eq('A: Settings gesamt (3 + 3 + 3)', await scalar(db, 'select count(*) from site_settings'), 9);
  eq('A: doppeltes create_tenant ist idempotent',
    await scalar(db, `select (public.create_tenant('t-b', 'Team B', 'b.example.test')).id`), 't-b');
  eq('A: weiterhin 3 Tenants', await scalar(db, `select count(*) from public.tenants`), 3);

  // ---- Links der Tenants B/C (nur t-c hat einen aktiven Link) -------------
  await db.exec(`
    insert into public.links (title, type, is_active, sort_order, tenant_id) values
      ('tb inaktiv 1', 'link', false, 1, 't-b'),
      ('tb inaktiv 2', 'link', false, 2, 't-b'),
      ('tc aktiv 1',   'link', true,  1, 't-c'),
      ('tc inaktiv 2', 'link', false, 2, 't-c');
  `);
  eq('A: Links gesamt', await scalar(db, 'select count(*) from links'), 7);
  eq('A: aktive Links gesamt', await scalar(db, 'select count(*) from links where is_active'), 3);

  // ---- Signups: erster je Tenant wird Admin -------------------------------
  await db.exec(signup(U.adminTB, 't-b'));
  await db.exec(signup(U.adminTC, 't-c'));
  await db.exec(signup(U.ersterLH, 'link-hub'));   // link-hub hat schon einen Admin
  await db.exec(signup(U.unbek, 't-gibt-es-nicht'));
  await db.exec(signup(U.ohneMeta, null));         // Fallback link-hub, Admin existiert

  eq('A: Trigger - t-b Admin gesetzt', await scalar(db, `
    select count(*) from public.user_roles
     where user_id = '${U.adminTB}' and role = 'admin' and tenant_id = 't-b'`), 1);
  eq('A: Trigger - t-c Admin gesetzt', await scalar(db, `
    select count(*) from public.user_roles
     where user_id = '${U.adminTC}' and role = 'admin' and tenant_id = 't-c'`), 1);
  eq('A: Trigger - kein 2. link-hub-Admin', await scalar(db, `
    select count(*) from public.user_roles where user_id = '${U.ersterLH}'`), 0);
  eq('A: Trigger - unbekannter Tenant ohne Fehler/Eintrag', await scalar(db, `
    select count(*) from public.user_roles where user_id = '${U.unbek}'`), 0);
  eq('A: Trigger - Signup ohne tenant_id ohne Admin-Eintrag (Fallback)', await scalar(db, `
    select count(*) from public.user_roles where user_id = '${U.ohneMeta}'`), 0);
  eq('A: user_roles gesamt', await scalar(db, 'select count(*) from user_roles'), 4);

  // ========================================================================
  //  RLS - oeffentlich (anon)
  // ========================================================================
  console.log('\n--- RLS als anon ---');
  await actAs(db, 'anon');
  eq('anon: sieht nur aktive Links (2 link-hub + 1 t-c)', await scalar(db, 'select count(*) from links'), 3);
  eq('anon: sieht Settings aller Tenants', await scalar(db, 'select count(*) from site_settings'), 9);
  eq('anon: sieht tenants', await scalar(db, 'select count(*) from tenants'), 3);
  eq('anon: sieht keine user_roles', await scalar(db, 'select count(*) from user_roles'), 0);
  eq('anon: sieht Uploads', await scalar(db, 'select count(*) from storage.objects'), 1);
  await expectError('anon: insert links', () =>
    db.query(`insert into public.links (title) values ('anon-hack')`));
  await expectError('anon: insert site_settings', () =>
    db.query(`insert into public.site_settings (key, value) values ('anon','x')`));
  await expectError('anon: insert storage', () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','link-hub/anon.png')`));
  await expectError('anon: create_tenant', () =>
    db.query(`select public.create_tenant('evil','Evil')`));

  // ========================================================================
  //  RLS - Admin von link-hub (Instanz 1 gegen B und C)
  // ========================================================================
  console.log('\n--- RLS als Admin von link-hub ---');
  await actAs(db, 'authenticated', U.adminLH);
  eq('lh-Admin: sieht eigene 3 + oeffentlichen aktiven t-c-Link', await scalar(db, 'select count(*) from links'), 4);
  eq('lh-Admin: sieht keine Links von t-b', await scalar(db, `select count(*) from links where tenant_id = 't-b'`), 0);
  eq('lh-Admin: sieht keinen inaktiven t-c-Link', await scalar(db, `
    select count(*) from links where tenant_id = 't-c' and is_active = false`), 0);
  eq('lh-Admin: sieht eigene Links vollstaendig', await scalar(db, `
    select count(*) from links where tenant_id = 'link-hub'`), 3);
  eq('lh-Admin: UPDATE fremder Zeilen trifft nichts',
    await scalar(db, `with u as (update public.links set title = 'hack' where tenant_id = 't-b' returning 1)
                       select count(*) from u`), 0);
  eq('lh-Admin: UPDATE in fremden Tenant (Zeile verschieben) trifft nichts',
    await scalar(db, `with u as (update public.links set tenant_id = 'link-hub' where tenant_id = 't-c' returning 1)
                       select count(*) from u`), 0);
  eq('lh-Admin: DELETE fremder Zeilen trifft nichts',
    await scalar(db, `with d as (delete from public.links where tenant_id = 't-b' returning 1)
                       select count(*) from d`), 0);
  await expectError('lh-Admin: INSERT in fremden Tenant', () =>
    db.query(`insert into public.links (title, tenant_id) values ('fremd', 't-b')`));
  eq('lh-Admin: INSERT ohne tenant_id -> DEFAULT link-hub',
    await scalar(db, `with i as (insert into public.links (title) values ('neu ohne tenant_id') returning tenant_id)
                       select tenant_id from i`), 'link-hub');
  eq('lh-Admin: UPDATE eigener Zeile', await scalar(db, `
    with u as (update public.links set title = 'eigen geaendert' where tenant_id = 'link-hub' and sort_order = 1 returning 1)
    select count(*) from u`), 1);
  eq('lh-Admin: Settings fremder Tenant unveraendert',
    await scalar(db, `with u as (update public.site_settings set value = 'hack' where tenant_id = 't-b' returning 1)
                       select count(*) from u`), 0);
  eq('lh-Admin: eigene Settings aenderbar',
    await scalar(db, `with u as (update public.site_settings set value = 'Eigenes Profil'
                                  where tenant_id = 'link-hub' and key = 'profile_name' returning 1)
                       select count(*) from u`), 1);
  await expectError('lh-Admin: INSERT Settings in fremden Tenant', () =>
    db.query(`insert into public.site_settings (tenant_id, key, value) values ('t-b','x','y')`));
  eq('lh-Admin: DELETE fremder Settings trifft nichts',
    await scalar(db, `with d as (delete from public.site_settings where tenant_id = 't-b' returning 1)
                       select count(*) from d`), 0);
  eq('lh-Admin: sieht nur eigene user_roles-Zeile', await scalar(db, 'select count(*) from user_roles'), 1);
  eq('lh-Admin: has_tenant_role(admin,t-b) ist false',
    await scalar(db, `select public.has_tenant_role('${U.adminLH}', 'admin', 't-b')`), false);
  eq('lh-Admin: has_tenant_role(admin,link-hub) ist true',
    await scalar(db, `select public.has_tenant_role('${U.adminLH}', 'admin', 'link-hub')`), true);
  await expectError('lh-Admin: create_tenant', () =>
    db.query(`select public.create_tenant('evil','Evil')`));

  // ---- Storage: link-hub-Admin --------------------------------------------
  console.log('\n--- Storage-Policies ---');
  await expectError('lh-Admin: Upload in fremden Ordner (t-b)', () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','t-b/x.png')`));
  eq('lh-Admin: Upload in eigenen Ordner',
    await scalar(db, `with i as (insert into storage.objects (bucket_id, name) values ('uploads','link-hub/new.png') returning 1)
                       select count(*) from i`), 1);
  await expectError('lh-Admin: Upload in die Wurzel', () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','wurzel.png')`));

  // ========================================================================
  //  RLS - Admin von t-b (Instanz B gegen A und C)
  // ========================================================================
  console.log('\n--- RLS als Admin von t-b ---');
  await actAs(db, 'authenticated', U.adminTB);
  eq('b-Admin: sieht eigene 2 + oeffentliche aktive (3 link-hub + 1 t-c)',
    await scalar(db, 'select count(*) from links'), 6);
  eq('b-Admin: sieht keine link-hub-Links ausser oeffentlichen aktiven',
    await scalar(db, `select count(*) from links where tenant_id = 'link-hub' and is_active = false`), 0);
  eq('b-Admin: sieht keinen inaktiven t-c-Link',
    await scalar(db, `select count(*) from links where tenant_id = 't-c' and is_active = false`), 0);
  eq('b-Admin: DELETE fremder Zeilen trifft nichts',
    await scalar(db, `with d as (delete from public.links where tenant_id = 'link-hub' returning 1)
                       select count(*) from d`), 0);
  await expectError('b-Admin: INSERT Settings in fremden Tenant', () =>
    db.query(`insert into public.site_settings (tenant_id, key, value) values ('link-hub','x','y')`));
  eq('b-Admin: UPDATE Settings von link-hub trifft nichts',
    await scalar(db, `with u as (update public.site_settings set value = 'hack' where tenant_id = 'link-hub' returning 1)
                       select count(*) from u`), 0);
  eq('b-Admin: sieht nur eigene user_roles-Zeile', await scalar(db, 'select count(*) from user_roles'), 1);
  await expectError('b-Admin: Upload in link-hub-Ordner', () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('uploads','link-hub/z.png')`));
  eq('b-Admin: Upload in eigenen Ordner',
    await scalar(db, `with i as (insert into storage.objects (bucket_id, name) values ('uploads','t-b/y.png') returning 1)
                       select count(*) from i`), 1);
  eq('b-Admin: loescht Alt-Datei in der Wurzel NICHT',
    await scalar(db, `with d as (delete from storage.objects where name = 'legacy-root.png' returning 1)
                       select count(*) from d`), 0);

  // ---- Storage: link-hub-Admin raeumt auf ---------------------------------
  await actAs(db, 'authenticated', U.adminLH);
  eq('lh-Admin: loescht Alt-Datei in der Wurzel',
    await scalar(db, `with d as (delete from storage.objects where name = 'legacy-root.png' returning 1)
                       select count(*) from d`), 1);
  eq('lh-Admin: loescht NICHT aus dem t-b-Ordner',
    await scalar(db, `with d as (delete from storage.objects where name = 't-b/y.png' returning 1)
                       select count(*) from d`), 0);
  await actAs(db, 'authenticated', U.adminTB);
  eq('b-Admin: loescht eigene Uploads',
    await scalar(db, `with d as (delete from storage.objects where name = 't-b/y.png' returning 1)
                       select count(*) from d`), 1);
  await actAs(db, 'postgres');
  eq('Storage gesamt nach Aufraeumen', await scalar(db, 'select count(*) from storage.objects'), 1);
  eq('Links gesamt (7 + 1 neuer)', await scalar(db, 'select count(*) from links'), 8);
  eq('user_roles gesamt', await scalar(db, 'select count(*) from user_roles'), 4);

  // ========================================================================
  //  Weiterer Tenant ohne Migration (Skalierung)
  // ========================================================================
  console.log('\n--- 4. Tenant ohne Schema-Aenderung ---');
  await db.exec(`select public.create_tenant('t-d', 'Team D', null)`);
  eq('4. Tenant angelegt', await scalar(db, `select count(*) from public.tenants`), 4);
  eq('4. Tenant Default-Settings', await scalar(db, `
    select count(*) from public.site_settings where tenant_id = 't-d'`), 3);
  await db.exec(signup(U.adminTD, 't-d'));
  eq('4. Tenant: erster Signup ist Admin', await scalar(db, `
    select count(*) from public.user_roles
     where user_id = '${U.adminTD}' and role = 'admin' and tenant_id = 't-d'`), 1);
  await actAs(db, 'authenticated', U.adminTD);
  eq('d-Admin: sieht nur eigene + oeffentliche aktive Links',
    await scalar(db, 'select count(*) from links'), 4); // 0 eigene, 2 link-hub aktiv + 1 t-c aktiv + 1 neuer link-hub-Link (aktiv)
  eq('d-Admin: DELETE fremder Zeilen trifft nichts',
    await scalar(db, `with d as (delete from public.links where tenant_id = 't-c' returning 1)
                       select count(*) from d`), 0);

  await actAs(db, 'postgres');
  return db;
}

// ============================================================================
//  Szenario B - Neuinstallation ueber supabase/setup.sql
// ============================================================================
async function scenarioB() {
  console.log('\n=== Szenario B: Neuinstallation via supabase/setup.sql ===');
  const db = await newDb();

  await runTx(db, sql('supabase/setup.sql'), 'supabase/setup.sql (frisch)');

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
  eq('B: Policies links', await scalar(db, `
    select count(*) from pg_policies where schemaname='public' and tablename='links'`), 5);
  eq('B: Policies site_settings', await scalar(db, `
    select count(*) from pg_policies where schemaname='public' and tablename='site_settings'`), 4);
  eq('B: Policies user_roles', await scalar(db, `
    select count(*) from pg_policies where schemaname='public' and tablename='user_roles'`), 1);
  eq('B: Storage-Policies', await scalar(db, `
    select count(*) from pg_policies where schemaname='storage' and tablename='objects'`), 3);

  // Neue Migration danach: muss fehlerfrei durchlaufen (idempotent)
  await runTx(db, sql(NEW_MIGRATION), 'Migration 20260930000000 erneut nach setup.sql');
  eq('B: danach weiterhin 1 Tenant', await scalar(db, 'select count(*) from tenants'), 1);
  eq('B: danach weiterhin 3 Settings', await scalar(db, 'select count(*) from site_settings'), 3);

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
  return db;
}

// ============================================================================
const start = Date.now();
await scenarioA();
await scenarioB();

console.log(`\n=== ${checks - failures}/${checks} Pruefungen OK, ${failures} Fehler (${Date.now() - start} ms) ===`);
process.exit(failures === 0 ? 0 : 1);

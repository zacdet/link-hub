#!/usr/bin/env node
/**
 * Lokaler Nachweis fuer supabase/scripts/seed_bufak.sql - OHNE Zugriff auf die
 * Live-DB.
 *
 * Aufbau wie multi_tenant_check.mjs: PGlite (WASM-PostgreSQL) mit minimalen
 * Supabase-Stubs fuer auth (auth.users + auth.uid()), storage
 * (buckets/objects/foldername) und die Rollen anon/authenticated. Das Schema
 * kommt aus supabase/setup.sql (Neuinstallation), damit der Seed gegen genau
 * das Schema laeuft, das erwartet wird.
 *
 * Geprueft wird:
 *   A) Nach 2x Seed: bufak hat genau 7 Links in Originalreihenfolge, die
 *      erwarteten site_settings (genau 15 Keys), keine Duplikate.
 *   B) link-hub (Bestands-Instanz) ist vor/nach dem Seed Byte-gleich.
 *   C) Der Seed ist idempotent und aktualisiert geaenderte bufak-Zeilen.
 *   D) Eine fremde Zeile (link-hub) mit einer der bufak-UUIDs bleibt unberuehrt.
 *   E) Statisch: das SQL nennt keinen anderen Mandanten und loescht nichts.
 *
 * Aufruf (PGlite liegt absichtlich NICHT im Repo):
 *   PGLITE_BASE=/pfad/mit/node_modules/package.json \
 *     node supabase/tests/seed_bufak_check.mjs
 *
 * Exit-Code 0 = alle Pruefungen gruen.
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
    JSON.stringify(actual) === JSON.stringify(expected),
    `  -> ist ${JSON.stringify(actual)}`);
}

// ---------------------------------------------------------------------- Stubs
const STUB_SQL = `
create role anon nologin;
create role authenticated nologin;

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

create or replace function storage.foldername(name text) returns text[]
  language plpgsql immutable as $fn$
  declare _parts text[];
  begin
    _parts := string_to_array(name, '/');
    return _parts[1:array_length(_parts, 1) - 1];
  end
  $fn$;
`;

const GRANT_SQL = `
grant usage on schema public, auth, storage to anon, authenticated;
grant select, insert, update, delete on all tables in schema storage to anon, authenticated;
grant execute on all functions in schema auth    to anon, authenticated;
grant execute on all functions in schema storage to anon, authenticated;
`;

// ------------------------------------------------------------------- Helfer
const SEED_SQL = 'supabase/scripts/seed_bufak.sql';
const SETUP_SQL = 'supabase/setup.sql';
const seeded = readFileSync(path_(SEED_SQL), 'utf8');

async function newDb() {
  const db = new PGlite();
  await db.exec(STUB_SQL);
  await db.exec(GRANT_SQL);
  return db;
}

/** Fuehrt SQL in einer Transaktion aus (beweist: Seed ist transaktionsfaehig). */
async function runTx(db, sqlText, label) {
  await db.transaction(async (tx) => { await tx.exec(sqlText); });
  console.log(`# ok: ${label}`);
}

async function scalar(db, q) {
  const r = await db.query(q);
  return r.rows[0] ? Object.values(r.rows[0])[0] : undefined;
}

async function rows(db, q) {
  const r = await db.query(q);
  return r.rows;
}

/** Vollstaendiger Zeilen-Schnappschuss eines Mandanten (alle Spalten). */
async function snapshot(db, tenant) {
  const links = await rows(db, `select * from public.links where tenant_id = '${tenant}' order by id`);
  const settings = await rows(db, `select * from public.site_settings where tenant_id = '${tenant}' order by key`);
  const roles = await rows(db, `select * from public.user_roles where tenant_id = '${tenant}' order by id`);
  return JSON.stringify({ links, settings, roles });
}

/** Bestandsdaten der Instanz link-hub (wie in supabase/setup.sql angelegt). */
const LINK_HUB_FIXTURE = `
insert into public.links (title, type, url, is_active, sort_order) values
  ('lh aktiv 1',   'link',     'https://example.org/1', true,  1),
  ('lh aktiv 2',   'music',    'https://example.org/2', true,  2),
  ('lh inaktiv 3', 'link',     null,                    false, 3),
  ('lh doku 4',    'document', null,                    true,  4);

update public.site_settings set value = 'BreFaK Links'
 where tenant_id = 'link-hub' and key = 'profile_name';

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin-lh@test.local');
insert into public.user_roles (user_id, role, tenant_id) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin', 'link-hub')
on conflict (user_id, role, tenant_id) do nothing;
`;

// Erwartete bufak-Links in Originalreihenfolge (links.bufak-wiwi.org).
const EXPECTED_LINKS = [
  ['Webseite',          'https://bufak-wiwi.org',             1],
  ['Zur Ratssitzung',   'https://bufak-wiwi.org/ratssitzung', 2],
  ['Twitter',           'https://twitter.com/bufak_wiwi/',    3],
  ['Nächste Konferenz', 'https://bufak-wiwi.org/ausrichter',  4],
  ['Konfetti',          'https://konfetti.bufak-wiwi.org',    5],
  ['Antragstool',       'https://antragstool.bufak-wiwi.org', 6],
  ['Wiki',              'https://wiki.bufak-wiwi.org',        7],
];

const EXPECTED_SETTINGS = {
  profile_name:  '@bufakwiwi',
  profile_bio:   '',
  profile_image: '/tenants/bufak/logo.png',
  profile_link:  'https://www.instagram.com/bufakwiwi/',
  favicon:       '/tenants/bufak/logo.png',
  site_title:    'BuFaK WiWi',
  theme_variant:    'standard',
  theme_background: '#1c2630',
  theme_card_bg:    '#08a5d1',
  theme_accent:     '#08a5d1',
  theme_radius:     '0rem',
  theme_font:       'Source Sans Pro',
  link_card_text:   '#1c2630',
  layout_max_width: '675px',
  footer_links:     '[{"label":"Impressum","url":"https://bufak-wiwi.org/impressum/"},'
    + '{"label":"Datenschutz","url":"https://bufak-wiwi.org/datenschutzerklaerung/"},'
    + '{"label":"Kontakt","url":"https://bufak-wiwi.org/kontakt/"}]',
};

async function linkRows(db, tenant) {
  return rows(db, `
    select sort_order, title, coalesce(url, '') as url, is_active, type
      from public.links where tenant_id = '${tenant}' order by sort_order, title`);
}

// ============================================================================
//  Szenario A/B/C - Schema, link-hub-Bestand, Seed 2x
// ============================================================================
async function scenarioSeed() {
  console.log('\n=== Szenario A/B: setup.sql + link-hub-Bestand + Seed (2x) ===');
  const db = await newDb();

  await runTx(db, readFileSync(path_(SETUP_SQL), 'utf8'), 'supabase/setup.sql (frisch)');
  await runTx(db, LINK_HUB_FIXTURE, 'link-hub-Beispieldaten');

  eq('A: vorher genau 1 Tenant', await scalar(db, 'select count(*) from public.tenants'), 1);
  eq('A: vorher 4 link-hub-Links',
    await scalar(db, `select count(*) from public.links where tenant_id='link-hub'`), 4);
  eq('A: vorher 3 link-hub-Settings',
    await scalar(db, `select count(*) from public.site_settings where tenant_id='link-hub'`), 3);

  const lhBefore = await snapshot(db, 'link-hub');
  const countsBefore = {
    links: await scalar(db, 'select count(*) from public.links'),
    settings: await scalar(db, 'select count(*) from public.site_settings'),
    tenants: await scalar(db, 'select count(*) from public.tenants'),
  };

  // ---- 1. Lauf -----------------------------------------------------------
  await runTx(db, seeded, 'seed_bufak.sql (1. Lauf)');

  eq('A: Tenant bufak vorhanden',
    await scalar(db, `select count(*) from public.tenants where id='bufak'`), 1);
  eq('A: Domain von bufak',
    await scalar(db, `select domain from public.tenants where id='bufak'`), 'links.bufak-wiwi.org');
  eq('A: 2 Tenants', await scalar(db, 'select count(*) from public.tenants'), 2);

  eq('A: genau 7 bufak-Links',
    await scalar(db, `select count(*) from public.links where tenant_id='bufak'`), 7);
  eq('A: Links in Originalreihenfolge (title|url|sort_order)',
    (await linkRows(db, 'bufak')).map((r) => [r.title, r.url, r.sort_order]),
    EXPECTED_LINKS);
  eq('A: alle bufak-Links aktiv',
    await scalar(db, `select count(*) from public.links where tenant_id='bufak' and not is_active`), 0);
  eq('A: bufak-Links sind alle genau ein Typ', await scalar(db, `
    select count(distinct type) from public.links where tenant_id='bufak'`), 1);
  eq('A: bufak-Links sind alle vom Typ link', await scalar(db, `
    select distinct type from public.links where tenant_id='bufak'`), 'link');
  eq('A: keine doppelten URLs',
    await scalar(db, `select count(distinct url) from public.links where tenant_id='bufak'`), 7);
  eq('A: keine doppelten Titel',
    await scalar(db, `select count(distinct title) from public.links where tenant_id='bufak'`), 7);

  eq('A: genau 15 bufak-Settings',
    await scalar(db, `select count(*) from public.site_settings where tenant_id='bufak'`),
    Object.keys(EXPECTED_SETTINGS).length);
  eq('A: bufak-Settings-Keys',
    await rows(db, `select key from public.site_settings where tenant_id='bufak' order by key`),
    Object.keys(EXPECTED_SETTINGS).sort().map((key) => ({ key })));
  for (const [key, value] of Object.entries(EXPECTED_SETTINGS)) {
    eq(`A: bufak-Setting ${key}`,
      await scalar(db, `select value from public.site_settings where tenant_id='bufak' and key='${key}'`),
      value);
  }

  // ---- 2. Lauf (Idempotenz) ---------------------------------------------
  await runTx(db, seeded, 'seed_bufak.sql (2. Lauf / Idempotenz)');

  eq('A: weiterhin 7 bufak-Links',
    await scalar(db, `select count(*) from public.links where tenant_id='bufak'`), 7);
  eq('A: weiterhin 15 bufak-Settings',
    await scalar(db, `select count(*) from public.site_settings where tenant_id='bufak'`), 15);
  eq('A: weiterhin 2 Tenants', await scalar(db, 'select count(*) from public.tenants'), 2);
  eq('A: Reihenfolge nach 2. Lauf',
    (await linkRows(db, 'bufak')).map((r) => [r.title, r.url, r.sort_order]),
    EXPECTED_LINKS);

  // ---- Bestand unveraendert ---------------------------------------------
  eq('B: link-hub-Zeilen byte-gleich vor/nach 2x Seed', await snapshot(db, 'link-hub'), lhBefore);
  eq('B: link-hub-Links unveraendert',
    await scalar(db, `select count(*) from public.links where tenant_id='link-hub'`), 4);
  eq('B: link-hub-Settings unveraendert',
    await scalar(db, `select count(*) from public.site_settings where tenant_id='link-hub'`), 3);
  eq('B: link-hub-Profilname unveraendert',
    await scalar(db, `select value from public.site_settings where tenant_id='link-hub' and key='profile_name'`),
    'BreFaK Links');
  eq('B: link-hub-Rollen unveraendert',
    await scalar(db, `select count(*) from public.user_roles where tenant_id='link-hub'`), 1);

  eq('B: Gesamtzahl Links (+7)', await scalar(db, 'select count(*) from public.links'),
    countsBefore.links + 7);
  eq('B: Gesamtzahl Settings (+15)', await scalar(db, 'select count(*) from public.site_settings'),
    countsBefore.settings + 15);
  eq('B: keine Links/Settings ohne Mandant',
    await scalar(db, `select count(*) from public.links where tenant_id is null`), 0);
  eq('B: keine Settings ohne Mandant',
    await scalar(db, `select count(*) from public.site_settings where tenant_id is null`), 0);

  // ---- C: geaenderte bufak-Zeile wird wiederhergestellt ------------------
  await db.exec(`update public.links set title='kaputt', url='https://evil.example'
                  where tenant_id='bufak' and sort_order = 1`);
  await db.exec(`update public.site_settings set value='x'
                  where tenant_id='bufak' and key='site_title'`);
  eq('C: Aenderung ist da',
    await scalar(db, `select title from public.links where tenant_id='bufak' and sort_order=1`), 'kaputt');

  await runTx(db, seeded, 'seed_bufak.sql (3. Lauf nach Aenderung)');
  eq('C: Titel wiederhergestellt',
    await scalar(db, `select title from public.links where tenant_id='bufak' and sort_order=1`), 'Webseite');
  eq('C: URL wiederhergestellt',
    await scalar(db, `select url from public.links where tenant_id='bufak' and sort_order=1`),
    'https://bufak-wiwi.org');
  eq('C: Setting wiederhergestellt',
    await scalar(db, `select value from public.site_settings where tenant_id='bufak' and key='site_title'`),
    'BuFaK WiWi');
  eq('C: weiterhin 7 bufak-Links',
    await scalar(db, `select count(*) from public.links where tenant_id='bufak'`), 7);
  eq('B: link-hub bleibt unveraendert', await snapshot(db, 'link-hub'), lhBefore);

  await db.close();
}

// ============================================================================
//  Szenario D - fremde Zeile mit einer bufak-UUID bleibt unberuehrt
// ============================================================================
async function scenarioForeignRow() {
  console.log('\n=== Szenario D: fremde Zeile mit bufak-UUID ===');
  const db = await newDb();
  await runTx(db, readFileSync(path_(SETUP_SQL), 'utf8'), 'supabase/setup.sql (frisch)');

  // link-hub belegt eine der festen bufak-UUIDs.
  await db.exec(`
    insert into public.links (id, tenant_id, title, type, sort_order) values
      ('b0fa0000-0000-4000-8000-000000000001', 'link-hub', 'gehoert link-hub', 'link', 99);
  `);
  const before = await snapshot(db, 'link-hub');

  await runTx(db, seeded, 'seed_bufak.sql');

  eq('D: fremde Zeile bleibt bei link-hub',
    await scalar(db, `select tenant_id from public.links where id='b0fa0000-0000-4000-8000-000000000001'`),
    'link-hub');
  eq('D: fremde Zeile bleibt unveraendert',
    await scalar(db, `select title from public.links where id='b0fa0000-0000-4000-8000-000000000001'`),
    'gehoert link-hub');
  eq('D: link-hub byte-gleich', await snapshot(db, 'link-hub'), before);
  eq('D: bufak bekommt die restlichen 6 Links',
    await scalar(db, `select count(*) from public.links where tenant_id='bufak'`), 6);
  eq('D: bufak-Settings trotzdem vollstaendig',
    await scalar(db, `select count(*) from public.site_settings where tenant_id='bufak'`), 15);

  await db.close();
}

// ============================================================================
//  Szenario E - statische Pruefung des Skripts
// ============================================================================
function scenarioStatic() {
  console.log('\n=== Szenario E: Seed-SQL statisch ===');
  // Kommentare ausblenden: die Erklaerung darf Mandanten nennen, der Code nicht.
  const code = seeded
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .toLowerCase();

  check('E: Code nennt keinen anderen Mandanten als bufak', !code.includes('link-hub'));
  check('E: loescht nichts (kein delete)', !code.includes('delete from'));
  check('E: keine Schema-Aenderung (kein alter table/drop/truncate)',
    !code.includes('alter table') && !code.includes('drop ') && !code.includes('truncate'));

  const inserts = [...code.matchAll(/insert into ([a-z_.]+)/g)].map((m) => m[1]);
  eq('E: schreibt nur in tenants/links/site_settings',
    [...new Set(inserts)].sort(), ['public.links', 'public.site_settings', 'public.tenants']);
  eq('E: genau 7 Link-Zeilen fuer bufak',
    (seeded.match(/b0fa0000-0000-4000-8000-00000000000\d/g) || []).length, 7);
  check('E: jeder Links-Upsert ist auf tenant_id bufak begrenzt',
    seeded.includes("where public.links.tenant_id = 'bufak'"));
  eq('E: alle Schreibzeilen nennen bufak',
    (code.match(/'bufak'/g) || []).length >= 3, true);
}

// ============================================================================
const start = Date.now();
await scenarioSeed();
await scenarioForeignRow();
scenarioStatic();

console.log(`\n=== ${checks - failures}/${checks} Pruefungen OK, ${failures} Fehler (${Date.now() - start} ms) ===`);
process.exit(failures === 0 ? 0 : 1);

-- ============================================================================
--  Tenant "bufak" befuellen (idempotent)
-- ----------------------------------------------------------------------------
--  Im Supabase-Dashboard unter "SQL Editor" ausfuehren - NACH supabase/setup.sql
--  bzw. der Migration supabase/migrations/20260930000000_multi_tenant.sql und
--  nach dem Deploy des tenant-faehigen Frontends.
--
--  Schreibt ausschliesslich Zeilen des Mandanten 'bufak'. Andere Mandanten
--  (insbesondere die Bestands-Instanz 'link-hub') werden nicht beruehrt: die
--  Links haben feste UUIDs, der Upsert ist zusaetzlich per
--  "where public.links.tenant_id = 'bufak'" abgesichert, die site_settings
--  laufen ueber den Unique-Key (tenant_id, key).
--
--  Mehrfaches Ausfuehren ist unschaedlich und fuehrt zu keinem Duplikat.
--
--  Voraussetzung: das Schema (setup.sql bzw. die Migration) ist eingespielt.
--  Der Tenant 'bufak' wird hier angelegt, falls er fehlt - existiert er schon
--  (z. B. mit domain links.bufak-wiwi.org), bleibt er unveraendert.
--
--  Logo: public/tenants/bufak/logo.png liegt im Repo und wird mit dem
--  Vercel-Build ausgeliefert.
-- ============================================================================

-- 1) Tenant sicherstellen (No-Op, wenn er schon existiert) --------------------
insert into public.tenants (id, name, domain)
values ('bufak', 'BuFaK WiWi', 'links.bufak-wiwi.org')
on conflict (id) do nothing;

-- 2) Links: genau die 7 aktuellen Eintraege in Originalreihenfolge -----------
-- Die beiden abgelaufenen PDF-Links (22. Sozialerhebung, Stellungnahme
-- BAföG-Wohngeltanteil) sind im Original bereits ausgeblendet und werden
-- deshalb nicht angelegt. `target_date` bleibt frei - es gibt keinen
-- Ablaufmechanismus im Frontend.
insert into public.links (id, tenant_id, title, subtitle, url, type, sort_order, is_active)
values
  ('b0fa0000-0000-4000-8000-000000000001', 'bufak', 'Webseite',          null, 'https://bufak-wiwi.org',              'link', 1, true),
  ('b0fa0000-0000-4000-8000-000000000002', 'bufak', 'Zur Ratssitzung',   null, 'https://bufak-wiwi.org/ratssitzung',  'link', 2, true),
  ('b0fa0000-0000-4000-8000-000000000003', 'bufak', 'Twitter',           null, 'https://twitter.com/bufak_wiwi/',     'link', 3, true),
  ('b0fa0000-0000-4000-8000-000000000004', 'bufak', 'Nächste Konferenz', null, 'https://bufak-wiwi.org/ausrichter',   'link', 4, true),
  ('b0fa0000-0000-4000-8000-000000000005', 'bufak', 'Konfetti',          null, 'https://konfetti.bufak-wiwi.org',     'link', 5, true),
  ('b0fa0000-0000-4000-8000-000000000006', 'bufak', 'Antragstool',       null, 'https://antragstool.bufak-wiwi.org',  'link', 6, true),
  ('b0fa0000-0000-4000-8000-000000000007', 'bufak', 'Wiki',              null, 'https://wiki.bufak-wiwi.org',         'link', 7, true)
on conflict (id) do update set
  title      = excluded.title,
  subtitle   = excluded.subtitle,
  url        = excluded.url,
  type       = excluded.type,
  sort_order = excluded.sort_order,
  is_active  = excluded.is_active
where public.links.tenant_id = 'bufak';

-- 3) Profil, Titel, Favicon ------------------------------------------------
-- Der Profilname ist im Original ein Link auf Instagram (profile_link).
insert into public.site_settings (tenant_id, key, value) values
  ('bufak', 'profile_name',  '@bufakwiwi'),
  ('bufak', 'profile_bio',   ''),
  ('bufak', 'profile_image', '/tenants/bufak/logo.png'),
  ('bufak', 'profile_link',  'https://www.instagram.com/bufakwiwi/'),
  ('bufak', 'favicon',       '/tenants/bufak/logo.png'),
  ('bufak', 'site_title',    'BuFaK WiWi')
on conflict (tenant_id, key) do update set value = excluded.value;

-- 4) Design (Werte aus der Vorlage links.bufak-wiwi.org) --------------------
-- theme_background/theme_card_bg/theme_accent/theme_font/theme_radius sind
-- vorhandene Keys; link_card_text und layout_max_width sind optionale,
-- zusaetzliche Keys (Fallback ohne sie = bisheriges Verhalten).
insert into public.site_settings (tenant_id, key, value) values
  ('bufak', 'theme_variant',    'standard'),
  ('bufak', 'theme_background', '#1c2630'),
  ('bufak', 'theme_card_bg',    '#08a5d1'),
  ('bufak', 'theme_accent',     '#08a5d1'),
  ('bufak', 'theme_radius',     '0rem'),
  ('bufak', 'theme_font',       'Source Sans Pro'),
  -- Button-Textfarbe des Originals (#1c2630). Eigener Key, weil theme_card_text
  -- im Ist-Code nur --card-foreground setzt, das die Link-Karten nicht lesen.
  ('bufak', 'link_card_text',   '#1c2630'),
  ('bufak', 'layout_max_width', '675px'),
  ('bufak', 'footer_links',     '[{"label":"Impressum","url":"https://bufak-wiwi.org/impressum/"},{"label":"Datenschutz","url":"https://bufak-wiwi.org/datenschutzerklaerung/"},{"label":"Kontakt","url":"https://bufak-wiwi.org/kontakt/"}]')
on conflict (tenant_id, key) do update set value = excluded.value;

-- 5) Kontrolle --------------------------------------------------------------
--   select key, value from public.site_settings where tenant_id = 'bufak' order by key;
--   select sort_order, title, url, is_active from public.links
--    where tenant_id = 'bufak' order by sort_order;   -- genau 7 Zeilen

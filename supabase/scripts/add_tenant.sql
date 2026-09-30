-- ============================================================================
--  Neuen Tenant (Instanz) anlegen - keine Schema-Aenderung noetig
-- ----------------------------------------------------------------------------
--  Ausfuehren NACH dem Deploy des tenant-faehigen Codes (siehe Kommentarkopf in
--  supabase/migrations/20260930000000_multi_tenant.sql): vorher wuerden die
--  aktiven Links des neuen Tenants oeffentlich auf den Bestands-Instanzen
--  erscheinen.
--
--  Beide Varianten sind idempotent. Die Default-site_settings (profile_name,
--  profile_bio, profile_image) legt der Trigger on_tenant_created automatisch
--  an (ON CONFLICT DO NOTHING).
-- ============================================================================

-- Variante 1: komfortabel per Funktion (nur service_role / postgres).
--   select public.create_tenant('t-b', 'Team B', 'b.example.com');
select public.create_tenant('t-b', 'Team B', 'b.example.com');

-- Variante 2: pures SQL im SQL-Editor.
--   insert into public.tenants (id, name, domain)
--   values ('t-b', 'Team B', 'b.example.com')
--   on conflict (id) do nothing;

-- Kontrolle: Tenant + automatisch angelegte Default-Settings
--   select id, name, domain from public.tenants;
--   select tenant_id, key, value from public.site_settings order by tenant_id, key;

-- Erster Signup je Tenant wird automatisch Admin. Der Tenant muss beim Signup
-- in den User-Metadaten mitgegeben werden (raw_user_meta_data->>'tenant_id'),
-- sonst greift der Fallback 'link-hub':
--   supabase.auth.signUp({ email, password, options: { data: { tenant_id: 't-b' } } })

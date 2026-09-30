# Tenant `bufak` einrichten (links.bufak-wiwi.org)

Der Mandant `bufak` liegt in derselben Datenbank wie die Bestands-Instanz
`link-hub`, getrennt nur durch `tenant_id`. Das Frontend ist mandantenneutral:
welcher Tenant ausgeliefert wird, entscheidet allein `VITE_TENANT_ID` im
Vercel-Projekt. **Es gibt keinen `if tenant === "bufak"`-Sonderfall im Code** –
alle Unterschiede (Titel, Favicon, Footer-Links, Logo, Farben, Schrift)
kommen aus `site_settings`.

Inhalt der Seite (7 Links, Design, Footer, Logo) entspricht
<https://links.bufak-wiwi.org/>. Die beiden dort schon abgelaufenen
PDF-Links (22. Sozialerhebung, Stellungnahme BAföG-Wohngeltanteil) werden
bewusst nicht angelegt.

## 1. SQL im Supabase-SQL-Editor

Voraussetzung: `supabase/setup.sql` bzw. die Migration
`supabase/migrations/20260930000000_multi_tenant.sql` ist eingespielt
(Tabellen `tenants`, `links`, `site_settings` mit `tenant_id`).

Dann im Dashboard → SQL Editor den kompletten Inhalt von

```
supabase/scripts/seed_bufak.sql
```

ausführen. Das Skript ist **idempotent** (feste Link-UUIDs + `on conflict`,
`site_settings` über den Unique-Key `(tenant_id, key)`) und kann beliebig oft
laufen: keine Duplikate, geänderte bufak-Zeilen werden auf die Soll-Werte
zurückgesetzt.

Sicherheitsnetz: alle Schreibzugriffe betreffen ausschließlich
`tenant_id = 'bufak'`; der Link-Upsert ist zusätzlich mit
`where public.links.tenant_id = 'bufak'` abgesichert. `link-hub` (und jeder
andere Tenant) bleibt unverändert – das prüft
`supabase/tests/seed_bufak_check.mjs` (Szenario B und D).

Kontrolle nach dem Lauf:

```sql
select key, value from public.site_settings where tenant_id = 'bufak' order by key;
select sort_order, title, url, is_active from public.links
 where tenant_id = 'bufak' order by sort_order;   -- genau 7 Zeilen
```

Existiert der Tenant `bufak` noch nicht, legt das Skript ihn an
(`on conflict (id) do nothing` – vorhandene Zeilen bleiben unangetastet).

## 2. Vercel-Projekt für links.bufak-wiwi.org

1. Environment-Variablen des Projekts prüfen (Settings → Environment
   Variables, für Production **und** Preview):
   - `VITE_TENANT_ID=bufak` ← entscheidend, sonst läuft die Domain als
     `link-hub`.
   - `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` (dieselben Werte
     wie im link-hub-Projekt; beide sind public und durch RLS geschützt).
   - optional `VITE_SITE_URL=https://links.bufak-wiwi.org` (nur für absolute
     `og:image`/`twitter:image`-URLs).
2. Den Branch dieses Arbeitspakets in `main` mergen.
3. Redeploy abwarten bzw. in Vercel manuell „Redeploy“ auslösen. Wichtig:
   Env-Variablen werden erst beim nächsten Build eingebacken – nach dem
   Setzen von `VITE_TENANT_ID` ist ein neuer Build nötig (kein „Restart“).
4. Kurztest: die Domain ausliefern lassen und im Browser prüfen, dass
   Tab-Titel „BuFaK WiWi“, das Logo, die blauen eckigen Buttons und die
   Footer-Links (Impressum/Datenschutz/Kontakt) erscheinen.

Das Logo liegt als Datei im Repo (`public/tenants/bufak/logo.png`, 256 px,
~25 kB) und wird mit dem Vercel-Build ausgeliefert – kein Storage-Bucket und
keine Storage-Policy nötig. `profile_image` und `favicon` zeigen beide darauf.
(Die Datei wird vom link-hub-Build mit ausgeliefert; das ist unkritisch.)

## 3. Admin-Zugang für bufak

Der Trigger `public.handle_first_admin` macht **den ersten registrierten
Benutzer je Tenant** automatisch zum Admin dieses Tenants. Der Tenant reist im
Signup-Metadatum mit: `src/pages/Auth.tsx` sendet `data: { tenant_id: TENANT_ID }`,
also den Wert von `VITE_TENANT_ID` der jeweiligen Domain.

1. Supabase → Authentication → Sign In / Providers: „Allow new users to sign
   up“ **kurz einschalten**.
2. `https://links.bufak-wiwi.org/auth` öffnen → „Noch kein Account?
   Registrieren“ → E-Mail + Passwort (mindestens 6 Zeichen) anlegen.
   Der Trigger legt daraufhin in `user_roles` die Zeile
   (`user_id`, `role = 'admin'`, `tenant_id = 'bufak'`) an; danach landet man
   im Admin-Panel unter `/admin`.
3. „Allow new users to sign up“ **wieder ausschalten** – sonst könnte sich
   jeder weitere Accounts anlegen. Weitere Admins danach gezielt in
   `public.user_roles` eintragen.
4. Prüfen:

```sql
select ur.user_id, ur.role, ur.tenant_id, u.email
  from public.user_roles ur join auth.users u on u.id = ur.user_id
 where ur.tenant_id = 'bufak';
```

Wichtig: `VITE_TENANT_ID` muss beim Signup schon `bufak` sein (Schritt 2).
Sonst fällt der Trigger auf `link-hub` zurück und der Account wird Admin der
falschen Instanz.

## Die site_settings von `bufak`

| Key | Wert | Wirkung |
| --- | --- | --- |
| `profile_name` | `@bufakwiwi` | Anzeigename |
| `profile_bio` | *(leer)* | keine Bio |
| `profile_image` | `/tenants/bufak/logo.png` | rundes Profilbild |
| `profile_link` | `https://www.instagram.com/bufakwiwi/` | Name wird klickbar |
| `favicon` | `/tenants/bufak/logo.png` | Tab-Icon |
| `site_title` | `BuFaK WiWi` | Browser-Tab-Titel |
| `theme_variant` | `standard` | keine 3D-Variante |
| `theme_background` | `#1c2630` | Seitenhintergrund |
| `theme_card_bg` | `#08a5d1` | Button-/Kartenfläche |
| `theme_accent` | `#08a5d1` | Hover-/Akzentfarbe |
| `theme_radius` | `0rem` | eckige Buttons |
| `theme_font` | `Source Sans Pro` | Schrift (wird nachgeladen) |
| `link_card_text` | `#1c2630` | Textfarbe der Button-Titel |
| `layout_max_width` | `675px` | Breite der Linkliste |
| `footer_links` | JSON-Array | Footer-Links (Impressum, Datenschutz, Kontakt) |

### Neue, optionale Keys

Diese Keys sind für **alle** Tenants optional; fehlt einer, gilt exakt das
bisherige Verhalten (deshalb ändert sich `link-hub` optisch nicht):

- `site_title`, `favicon` – waren schon vorhanden und unverändert.
- `footer_links` – JSON-String
  `[{"label":"Impressum","url":"https://…"}, …]`. Ist er gesetzt, rendert der
  Footer diese Links (Farbe = Theme-Text) statt „developed by zacdet“.
  Ungültiges JSON wird ignoriert.
- `profile_link` – macht den Profilnamen zu einem Link (neuer Tab).
- `layout_max_width` – CSS-Breite der Linkliste (Default `max-w-md` = 448 px).
- `link_card_text` – Textfarbe der Link-Karten-Titel. Warum ein eigener Key:
  `theme_card_text` wird vom bestehenden Code zwar auf `--card-foreground`
  gesetzt, die Link-Karten lesen aber `--foreground`
  (`<h3 class="text-foreground">`). Ein Umstellen hätte die Bestands-Instanz
  verändern können; `link_card_text` fällt ohne den Key per
  `hsl(var(--link-card-text, var(--foreground)))` auf das bisherige Verhalten
  zurück.
- `theme_font` – eine im Admin gewählte Google-Schrift wird jetzt tatsächlich
  nachgeladen (`ThemeProvider`). Vorher fiel z. B. „Source Sans Pro“ still auf
  die Systemschrift zurück.

## Bekannte, bewusste Abweichungen vom Original

- Der Hover des Originals legt zusätzlich `opacity: .3` auf den Button. Das
  Theme-Modell kennt keine Hover-Deckkraft; `theme_accent = #08a5d1` ist die
  im Original dokumentierte Hover-Farbe, es bleibt also bei Farbwechsel +
  leichtem Anheben.
- Der Profilname ist `#f2f2f2` statt `#bbb` (es gibt keinen eigenen Key für
  die Namensfarbe; die Standard-Textfarbe ist nah dran).
- Karten zeigen weiterhin das kleine Label (`LINK`) über dem Titel; das
  Original kennt nur den Titel. Das Label ist Teil des bestehenden Designs.

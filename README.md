# BreFaK Links

Eine selbst gehostete **Linktree-Alternative** – eine zentrale Seite, die alle
wichtigen Links, Dokumente und Infos auf einen Blick bündelt. Gebaut für die
82. BuFaK in Bremen 2026, aber für jeden Anlass nutzbar.

Im Unterschied zu Linktree gehören dir die Daten selbst: alles liegt in deinem
eigenen Supabase-Projekt und lässt sich über ein integriertes Admin-Panel
verwalten.

## Features

- **Link-Sammlung** – beliebig viele Links, per Drag & Drop sortierbar
- **Dokumenten-Download** – Dateien direkt aus dem Supabase Storage anbieten
- **Musik-Player** – Hintergrund-/Eventmusik
- **Countdown-Timer** – z. B. bis zum Event
- **Admin-Panel** – Inhalte ohne Code-Änderung pflegen (geschützt per Login)

## Tech-Stack

- [Vite](https://vitejs.dev/) + React + TypeScript
- Tailwind CSS + shadcn/ui (Radix)
- [Supabase](https://supabase.com/) (Postgres, Auth, Storage)

## Einrichtung

### 1. Repo klonen & Abhängigkeiten installieren

```bash
git clone https://github.com/zacdet/stuga_linktree.git
cd stuga_linktree
npm install
```

### 2. Supabase-Projekt anlegen

1. Auf [supabase.com](https://supabase.com/) ein kostenloses Projekt erstellen.

2. **Schema einspielen:** Im Dashboard → **SQL Editor** den kompletten Inhalt
   von [`supabase/setup.sql`](supabase/setup.sql) einfügen und ausführen.
   Das legt in einem Rutsch alles an: Tabellen (`links`, `site_settings`,
   `user_roles`), Row Level Security samt Policies, den öffentlichen
   Storage-Bucket `uploads` sowie alle nötigen Trigger und Funktionen.

3. **Admin-Account erstellen:** Der **erste** Benutzer, der sich registriert,
   wird automatisch zum Admin (dafür sorgt ein Trigger aus dem Setup-Script).
   - Sicherstellen, dass in *Authentication → Sign In / Providers → Email*
     „Allow new users to sign up" **aktiviert** ist.
   - App starten (siehe Schritt 4), `/auth` öffnen und mit deiner E-Mail
     registrieren → dieser Account ist jetzt Admin.

4. **Registrierung wieder abschalten:** Danach „Allow new users to sign up"
   **deaktivieren**, damit sich niemand Fremdes einloggen kann.

> **Sicherheit:** Row Level Security ist dein eigentlicher Schutz – der
> Publishable Key ist öffentlich. Schreibzugriff (Links/Einstellungen/Uploads)
> haben nur eingeloggte Admins; alle anderen können ausschließlich aktive Links
> und Profil-Einstellungen *lesen*.

### 3. Umgebungsvariablen setzen

`.env.example` nach `.env` kopieren und die Werte aus deinem Supabase-Projekt
eintragen (*Project Settings → API*):

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://dein-projekt.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxxxxxxxxxxxxxx
```

> Beide Werte sind „public" und landen ohnehin im Browser-Bundle – sie sind
> durch RLS geschützt. Den geheimen **`service_role`-Key niemals** in die `.env`
> oder ins Repo schreiben.

### 4. Starten

```bash
npm run dev      # Entwicklungsserver
npm run build    # Produktions-Build
npm run preview  # Build lokal testen
```

Das Admin-Panel ist unter `/admin` erreichbar.

## Mehrere Linktrees (Multitenant)

Eine Codebasis, **eine** Supabase-Datenbank – aber beliebig viele Instanzen
(„Trees"). Getrennt werden sie allein durch die Env-Variable `VITE_TENANT_ID`.
Dieser Abschnitt beschreibt, wie man einen neuen Tree anlegt und ausrollt,
ohne Code anzufassen.

### Konzept

- **Eine Datenbank für alle Trees.** Jede Zeile in `links`, `site_settings`
  und `user_roles` trägt eine `tenant_id`. Zusätzlich gibt es die Tabelle
  `tenants` (`id`, `name`, `domain`), die die bekannten Trees auflistet.
- **Isolation erzwingt die Datenbank, nicht das Frontend.** Die Policies prüfen
  `has_tenant_role(auth.uid(), 'admin', tenant_id)` – ein Admin eines Trees ist
  im anderen Tree kein Admin. Öffentlich lesbar sind weiterhin nur aktive
  Links und Profil-Einstellungen.
- **Das Frontend filtert nur für die Anzeige.** Alle mandantengetrennten
  Zugriffe laufen über `src/lib/tenantDb.ts`, das `tenant_id = VITE_TENANT_ID`
  setzt/filtert. Selbst wenn der Filter umgangen würde, greift die RLS.
- **Ein neuer Tree ist keine Code-/Schema-Änderung**, sondern nur eine neue
  Zeile in `tenants` (per `create_tenant(...)`/`add_tenant.sql`) plus eine
  Env-Variable im Deployment.

### Umgebungsvariablen

| Variable | Pflicht | Bedeutung |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | ja | URL des Supabase-Projekts. **In allen Trees identisch → gemeinsame DB.** |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | ja | Public Key desselben Projekts. Ebenfalls in allen Trees identisch. |
| `VITE_TENANT_ID` | ja für neue Trees | Mandant dieser Instanz. Fehlt/leer → Default `link-hub` (erste Instanz). |
| `DEV_PORT` | nein | Dev-Server-Port, Default `8080`. Der zweite Tree lokal z. B. `8081`. |
| `VITE_SITE_URL` | nein | Absolute Basis-URL für `og:image`/`twitter:image` (z. B. `https://links.example.org`). Leer → relative URLs. |

> Die Domain steht **nirgends** im Code; `index.html` nutzt den Platzhalter
> `__SITE_URL__`, den `vite.config.ts` zur Build-Zeit aus `VITE_SITE_URL` füllt.

### Empfehlung: eine Codebasis, N Vercel-Projekte

Lege für jeden Tree ein **eigenes Vercel-Projekt an, alle aus demselben
GitHub-Repo**, und unterscheide sie nur über `VITE_TENANT_ID` (plus Domain in
den Vercel-Settings). Ein Push deployt dann alle Trees; es gibt keinen
Code-Drift und nichts doppelt zu pflegen.

| | Ein Repo, N Vercel-Projekte (Empfehlung) | Echte Kopie (`git clone`) |
| --- | --- | --- |
| Code | eine Quelle, ein Push deployt alle Trees | Kopie muss per `git pull` synchron gehalten werden |
| Vercel | N Projekte, nur Env unterschiedlich | N Projekte, je ein Repo |
| Pflegeaufwand | minimal, keine Drift möglich | Pull-/Sync-Aufwand, Drift-Risiko |
| Wann sinnvoll | Standardfall | wenn ein Tree nachweislich abweichen soll |

Der Ordner `link-hub-2` (siehe unten) ist bewusst so eine **Kopie** – er hat
`origin` = lokaler `link-hub`-Ordner, sonst identischen Code und nur eine eigene
`.env.local`. Für Vercel nimm trotzdem die empfohlene Variante (dasselbe
GitHub-Repo, zweites Vercel-Projekt); die Kopie dient dem lokalen Parallelbetrieb.

### Ausroll-Reihenfolge (wichtig)

1. **Migration anwenden**, sobald sie im Repo ist: entweder `supabase db push`
   oder den Inhalt von `supabase/migrations/*_multi_tenant.sql` im
   **SQL-Editor** ausführen.
2. Danach die **erste Instanz** (`VITE_TENANT_ID=link-hub`) neu deployen.
3. **Erst dann** weitere Trees anlegen/befüllen.

Grund: Der alte, noch nicht mandantenfähige Code kennt `tenant_id` nicht und
würde öffentlich die Links **aller** Trees anzeigen. Deshalb zuerst die
DB-Umstellung, dann den neuen Code deployen, dann den zweiten Tree anlegen.

### Umstellung einer bestehenden Installation (Live-DB)

`supabase/migrations/20260930000000_multi_tenant.sql` ist für Bestands-DBs
geschrieben, in denen `user_roles.role` und `links.type` **`text`** sind (keine
Enum-Typen) und `links.target_date` bereits existiert. Sie ist idempotent
(mehrfach ausführbar) und legt keine neuen Typen an.

**1. Vorab-Check** (im SQL-Editor, nur lesend):

```sql
select table_name, column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name in ('links', 'site_settings', 'user_roles')
 order by table_name, ordinal_position;

select p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('has_role', 'has_tenant_role');

select schemaname, tablename, policyname from pg_policies
 where (schemaname, tablename) in
   (('public','links'), ('public','site_settings'), ('public','user_roles'), ('storage','objects'));

select (select count(*) from public.links)         as links,
       (select count(*) from public.site_settings) as settings,
       (select count(*) from public.user_roles)    as user_roles;
```

**2. Ausführen:** den kompletten Inhalt von
`supabase/migrations/20260930000000_multi_tenant.sql` im SQL-Editor einfügen
und starten (alternativ `supabase db push`). Läuft ohne Fehler durch = fertig.

**3. Kontroll-Query** danach – alle Bestandszeilen müssen in `link-hub` stehen,
es darf nichts gelöscht sein:

```sql
select tenant_id, count(*) from public.links group by 1;
select tenant_id, count(*) from public.site_settings group by 1;
select tenant_id, role, count(*) from public.user_roles group by 1, 2;
```

**4.** Erst danach den tenant-fähigen Code deployen, dann weitere Trees anlegen.

### Lokaler Nachweis ohne Live-DB

`supabase/tests/multi_tenant_check.mjs` baut in PGlite (WASM-PostgreSQL) eine
Test-DB im Ist-Zustand der Live-Installation nach (`role`/`type` als `text`,
`target_date` vorhanden, 8 Links, 1 Admin, Supabase-Stubs für `auth`/`storage`),
spielt die Migration zweimal ein, prüft die RLS-Isolation mit vier Tenants und
vergleicht `supabase/setup.sql` (Neuinstallation) mit dem Ergebnis der
Bestands-DB + Migration. PGlite liegt bewusst nicht im Repo:

```bash
PGLITE_BASE=/pfad/mit/node_modules/package.json node supabase/tests/multi_tenant_check.mjs
```

Referenzlauf: `supabase/tests/multi_tenant_check.out.txt` (274/274 Prüfungen OK).

### Checkliste „Neuen Tree hinzufügen"

Kein Code, keine Migration – nur diese fünf Schritte:

1. **Tenant anlegen:** im SQL-Editor `supabase/scripts/add_tenant.sql`
   (bzw. `select public.create_tenant('<id>', '<Name>', '<domain>');`)
   ausführen. Das legt die Zeile in `tenants` an und erzeugt per Trigger die
   Default-`site_settings`.
2. **Vercel-Projekt anlegen**: aus demselben GitHub-Repo, Framework **Vite**,
   Build **`npm run build`**, Output **`dist`**, Env-Variablen wie oben –
   **Production und Preview** – mit `VITE_TENANT_ID=<id>`.
3. **Domain zuordnen**: Project → **Settings → Domains** → Domain hinzufügen und
   den angezeigten DNS-Eintrag (`A` für die Apex-Domain, `CNAME` für
   `www`) beim Domain-Anbieter setzen. Vercel zeigt den genauen Zielwert an.
4. **Redirect-URL ergänzen**: in Supabase unter *Authentication → URL
   Configuration* die neue Domain als Redirect-URL eintragen (siehe unten).
5. **Ersten Admin registrieren**: auf der neuen Domain über `/auth`
   registrieren → der Trigger macht diesen ersten Nutzer zum Admin **dieses**
   Trees. Danach „Allow new users to sign up" wieder ausschalten.

### Vercel-Projekt (Details)

- **Framework Preset:** Vite. **Build Command:** `npm run build`.
  **Output Directory:** `dist`. (`vercel.json` enthält nur den SPA-Rewrite
  `/(.*) → /index.html`, keine Domain.)
- **Environment Variables:** alle Variablen aus der Tabelle oben, für
  **Production und Preview**. `VITE_TENANT_ID` ist der einzige Unterschied
  zwischen den Projekten.
- **Domain:** unter *Project → Settings → Domains* hinzufügen; den DNS-Eintrag
  (`A`/`CNAME` mit dem von Vercel angezeigten Ziel) beim Anbieter setzen.
- Kein `vercel`-CLI-Deploy nötig – die Git-Integration deployt bei jedem Push.

### Supabase Auth: Redirect-URLs

Unter *Authentication → URL Configuration*:

- **Site URL:** bleibt die **erste** Instanz (dorthin zeigen Bestätigungs-Mails
  ohne eigenes `emailRedirectTo`).
- **Redirect URLs:** alle Instanzen eintragen, z. B.
  - `https://links.example.org/**` (Tree 1)
  - `https://links2.example.org/**` (Tree 2)
  - `https://*.vercel.app/**` (Preview-Deployments)
  - `http://localhost:8080/**`, `http://localhost:8081/**` (lokal)

Der Signup in `src/pages/Auth.tsx` übergibt `emailRedirectTo: window.location.origin`,
damit die Bestätigungsmail auf **die** Domain zurückführt, auf der man sich
registriert hat – nicht auf die Site-URL von Tree 1.

### Erster Admin je Instanz

- Admin-Rollen hängen an `user_roles.tenant_id` – sie gelten **nur je Tree**.
  Derselbe Auth-Benutzer wird **nicht** automatisch in beiden Trees Admin.
- Der Trigger macht den ersten Signup **eines Trees** zu dessen Admin (nur wenn
  dort noch keiner existiert). Für den neuen Tree also einfach auf der neuen
  Domain registrieren.
- „Allow new users to sign up" ist eine **projektweite** Einstellung (gilt für
  alle Trees): zum Anlegen des ersten Admins **vorübergehend einschalten**,
  danach wieder **ausschalten**.

### Sessions: eine Login-Session pro Domain

`src/integrations/supabase/client.ts` nutzt `auth: { storage: localStorage,
persistSession: true }`. Der Browser trennt `localStorage` **pro Origin** –
die Logins der Trees sind daher unabhängig, ohne Cookie-/Domain-Setup. Wer
sich in Tree 1 abmeldet, bleibt in Tree 2 angemeldet (und umgekehrt).

### Verbindungen & Limits (auch bei 10+ Trees)

Kurzfassung: **Die Anzahl der Vercel-Projekte erhöht die Datenbank-Verbindungen
nicht.** Die App ist eine statische SPA und spricht Supabase ausschließlich über
HTTPS (PostgREST/Auth/Storage); es gibt keine direkten Postgres-Verbindungen und
keine Serverless-Funktionen mit DB-Zugriff. Belegt mit:

```bash
grep -rn "pg\b\|postgres://\|DATABASE_URL" src vercel.json package.json 2>/dev/null  # → keine Treffer
ls api 2>/dev/null                                                                    # → kein api/-Ordner
grep -n '"pg"\|postgres' package.json                                                 # → keine pg-Dependency
```

Die Postgres-Verbindungen hält der supabase-eigene PostgREST-Pool; Vercel
öffnet keine. Bei 10+ Projekten sind daher eher die **Plan-Grenzen von
Supabase** relevant (API-Requests, Egress, Storage, Auth-MAU) sowie die
Rate-Limits für Auth-E-Mails – nicht die Verbindungszahl.

> Falls später doch Serverless-Funktionen mit **direktem** DB-Zugriff
> dazukommen: den Supavisor-Pooler im **Transaction-Mode (Port 6543)** statt
> der direkten Verbindung verwenden und das Pool-Limit des Plans beachten.

Der Keep-Alive-Workflow (`.github/workflows/keep-alive.yml`) pro DB **einmal**
nötig – er gehört zur Supabase-Datenbank, nicht zum einzelnen Tree.

### Lokale Kopie `link-hub-2`

Der Ordner `/Users/verno/Documents/Antigravity/link-hub-2` ist ein `git clone`
des Repos mit `origin` = **lokaler** `link-hub`-Ordner:

- **Update:** `git pull` im Kopie-Ordner. Die Kopie enthält **keine eigenen
  Code-Änderungen** – nur eine eigene `.env.local`.
- `.env.local` (nicht versioniert, siehe `.gitignore`) kopiert
  `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` aus dem Original
  (identisch, gleiche DB) und ergänzt:
  ```env
  VITE_TENANT_ID=link-hub-2
  DEV_PORT=8081
  ```
- **Vor dem ersten Start** muss der Tenant in der DB existieren:
  `select public.create_tenant('link-hub-2', 'link-hub-2');`
- Im **Original**-Ordner gilt weiterhin `VITE_TENANT_ID=link-hub` (bzw. der
  Default, wenn die Variable fehlt). Die `.env.local` des Originals bleibt
  unverändert.
- Start: `npm run dev` in der Kopie → `http://localhost:8081/`.

## Supabase wach halten (Free Tier)

Im **Supabase Free Tier** wird ein Projekt nach **7 Tagen Inaktivität pausiert**.
Damit das auf einer wenig besuchten Seite nicht passiert, liegt unter
`.github/workflows/keep-alive.yml` eine GitHub Action, die das Projekt **täglich
um 10:00 UTC** mit einer kleinen Read-Anfrage anpingt.

Damit die Action läuft, im GitHub-Repo unter
**Settings → Secrets and variables → Actions** zwei Secrets anlegen:

| Secret | Wert |
| --- | --- |
| `VITE_SUPABASE_URL` | deine Supabase-Projekt-URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | dein Publishable Key |

Die Action lässt sich unter *Actions → Keep Supabase Alive → Run workflow* auch
manuell auslösen.

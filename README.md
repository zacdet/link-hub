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

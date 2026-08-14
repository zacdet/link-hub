-- Keepalive-Tabelle für .github/workflows/keep-alive.yml
--
-- Der Workflow schrieb bisher nur einen REST-GET gegen /rest/v1/links. Im
-- Schwesterprojekt helfi-manager liess sich nachweisen, dass Supabase solche
-- Gateway-Requests zwar mit HTTP 200 quittiert und loggt, die 7-Tage-
-- Inaktivitaetsuhr des Free-Plans dadurch aber NICHT zurueckgesetzt wird:
-- das Projekt pausierte dort dreimal 3-4 Tage nach einem erfolgreichen Ping.
-- Deshalb jetzt zusaetzlich echte Schreiblast auf der Datenbank.

CREATE TABLE IF NOT EXISTS public.keepalive (
  id         SMALLINT PRIMARY KEY,
  last_ping  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- RLS an, bewusst ohne Policies: keine Anwendungstabelle, soll ueber die
-- PostgREST-API unsichtbar bleiben. Der Workflow schreibt als Owner-Rolle
-- und wird von RLS nicht eingeschraenkt.
ALTER TABLE public.keepalive ENABLE ROW LEVEL SECURITY;

// Optionale Zusatz-Einstellungen pro Mandant (site_settings).
//
// Der Footer war bisher fest verdrahtet ("developed by zacdet"). Mandanten
// koennen ueber den optionalen Key `footer_links` eigene Links (Impressum,
// Datenschutz, Kontakt, ...) hinterlegen. Der Wert ist ein JSON-String:
//
//   [{"label":"Impressum","url":"https://example.org/impressum/"}, ...]
//
// Fehlt der Key oder ist er unbrauchbar (kein Array, kaputtes JSON, Eintraege
// ohne label/url), bleibt der bisherige Footer stehen. Es gibt bewusst keinen
// mandantenspezifischen Sonderfall im Code - die Werte kommen ausschliesslich
// aus den site_settings des jeweils laufenden Mandanten.

export interface FooterLink {
  label: string;
  url: string;
}

export function parseFooterLinks(raw: string | undefined | null): FooterLink[] {
  if (!raw || !raw.trim()) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const links: FooterLink[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const { label, url } = entry as { label?: unknown; url?: unknown };
    if (typeof label !== "string" || typeof url !== "string") continue;
    const trimmedLabel = label.trim();
    const trimmedUrl = url.trim();
    if (!trimmedLabel || !trimmedUrl) continue;
    links.push({ label: trimmedLabel, url: trimmedUrl });
  }
  return links;
}

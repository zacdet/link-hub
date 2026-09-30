// Lokaler Spiegel der zuletzt von Supabase geladenen Daten (localStorage).
//
// Ursache des frueheren Lade-Screens in src/pages/Index.tsx: Die Startseite
// wartete per Early-Return auf ZWEI Supabase-Roundtrips (links +
// site_settings), bevor ueberhaupt das Seitengeraest zu sehen war. Bei
// Wiederbesuchen liegen die zuletzt bekannten Daten jetzt sofort vor und
// werden parallel im Hintergrund aufgefrischt.
//
// Der Key traegt ein Tenant-Praefix (VITE_TENANT_ID, sonst "default"), damit
// spaeter nicht versehentlich Daten verschiedener Mandanten im selben
// Speicher landen. Frische Supabase-Antworten ueberschreiben den Spiegel
// immer (react-query laedt beim Mounten neu).
import { useEffect, useState } from "react";
import { useLinks, useSiteSettings } from "@/hooks/useLinks";
import type { Database } from "@/integrations/supabase/types";

type Link = Database["public"]["Tables"]["links"]["Row"];
export type SiteSettings = Record<string, string>;

const TENANT = import.meta.env.VITE_TENANT_ID ?? "default";

export const LINKS_CACHE_KEY = `linkhub:${TENANT}:links`;
export const SETTINGS_CACHE_KEY = `linkhub:${TENANT}:settings`;

export function readLocalCache<T>(key: string): T | undefined {
  try {
    // window.localStorage: greift auch in jsdom-Tests (Node hat seit v22 ein
    // eigenes, hier leeres localStorage-Global, das sonst dazwischenfunkt).
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    // localStorage gesperrt (Private Mode) oder Wert unbrauchbar
    return undefined;
  }
}

export function writeLocalCache<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* siehe readLocalCache */
  }
}

// Duenne Huelle um die bestehenden Queries: Die Query-Funktionen in
// src/hooks/useLinks.ts bleiben unangetastet (dort laeuft parallel der
// Multi-Tenant-Umbau). Hier kommt nur der lokale Spiegel dazu - als Startwert
// fuer den ersten Paint und als Schreibvorgang nach jedem Erfolg.
export function useLinksWithCache() {
  const query = useLinks();
  const [cached] = useState(() => readLocalCache<Link[]>(LINKS_CACHE_KEY));

  useEffect(() => {
    if (query.data) writeLocalCache(LINKS_CACHE_KEY, query.data);
  }, [query.data]);

  return {
    ...query,
    data: query.data ?? cached,
    // Mit Spiegel sofort rendern, nur ohne Spiegel ist wirklich "leer".
    isLoading: query.isLoading && !cached,
  };
}

export function useSiteSettingsWithCache() {
  const query = useSiteSettings();
  const [cached] = useState(() => readLocalCache<SiteSettings>(SETTINGS_CACHE_KEY));

  useEffect(() => {
    if (query.data) writeLocalCache(SETTINGS_CACHE_KEY, query.data);
  }, [query.data]);

  return {
    ...query,
    data: query.data ?? cached,
    isLoading: query.isLoading && !cached,
  };
}

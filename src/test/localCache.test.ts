import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  readLocalCache,
  writeLocalCache,
  LINKS_CACHE_KEY,
  SETTINGS_CACHE_KEY,
} from "@/lib/localCache";

// localCache zieht die Query-Huellen aus src/hooks/useLinks; das Modul importiert
// den Supabase-Client und wuerde ohne Umgebungsvariablen beim Import werfen.
vi.mock("@/hooks/useLinks", () => ({
  useLinks: () => ({ data: undefined, isLoading: true }),
  useSiteSettings: () => ({ data: undefined, isLoading: true }),
}));

// In dieser Umgebung liefert jsdom kein localStorage (Node 26 hat ein eigenes
// Global ohne --localstorage-file). Fuer den Test genuegt ein einfacher Speicher.
if (!window.localStorage) {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    },
  });
}

describe("localCache: lokaler Spiegel", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("stellt den Tenant vor den Schluessel (ohne VITE_TENANT_ID: default)", () => {
    expect(LINKS_CACHE_KEY).toBe("linkhub:default:links");
    expect(SETTINGS_CACHE_KEY).toBe("linkhub:default:settings");
  });

  it("nimmt VITE_TENANT_ID als Praefix", async () => {
    vi.stubEnv("VITE_TENANT_ID", "bufak");
    vi.resetModules();
    const mod = await import("@/lib/localCache");
    expect(mod.LINKS_CACHE_KEY).toBe("linkhub:bufak:links");
    expect(mod.SETTINGS_CACHE_KEY).toBe("linkhub:bufak:settings");
    vi.unstubAllEnvs();
  });

  it("schreibt und liest Werte als JSON", () => {
    const links = [{ id: "1", title: "Erstiguide" }];
    writeLocalCache(LINKS_CACHE_KEY, links);
    expect(readLocalCache(LINKS_CACHE_KEY)).toEqual(links);
    expect(readLocalCache(SETTINGS_CACHE_KEY)).toBeUndefined();
  });

  it("liefert bei kaputtem Inhalt undefined, statt zu werfen", () => {
    window.localStorage.setItem(LINKS_CACHE_KEY, "{kaputt");
    expect(readLocalCache(LINKS_CACHE_KEY)).toBeUndefined();
  });
});

import { useEffect } from "react";
import { useSiteSettingsWithCache } from "@/lib/localCache";

// Convert hex to HSL string for CSS variables
function hexToHsl(hex: string): string | null {
  hex = hex.replace("#", "");
  if (hex.length !== 6) return null;
  const r = parseInt(hex.substring(0, 2), 16) / 255;
  const g = parseInt(hex.substring(2, 4), 16) / 255;
  const b = parseInt(hex.substring(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }

  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

// Derive lighter/darker variants
function adjustLightness(hsl: string, amount: number): string {
  const parts = hsl.match(/([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/);
  if (!parts) return hsl;
  const h = parseFloat(parts[1]);
  const s = parseFloat(parts[2]);
  const l = Math.min(100, Math.max(0, parseFloat(parts[3]) + amount));
  return `${h} ${s}% ${l}%`;
}

// Generische CSS-Familien: dafuer gibt es kein Webfont zum Nachladen.
const GENERIC_FONT_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "inherit",
  "initial",
  "unset",
]);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Aus dem lokalen Spiegel (src/lib/localCache.ts), damit das Theme bei
  // Wiederbesuchen sofort steht und nicht erst nach der Supabase-Antwort sprang.
  const { data: settings } = useSiteSettingsWithCache();

  // Browser-Tab-Titel setzen (vom Profil-Tab im Admin pflegbar).
  // Zusaetzlich spiegeln, damit das Inline-Skript in index.html ihn beim
  // naechsten Aufruf schon vor dem ersten Paint setzen kann - sonst blitzt
  // bis zur Supabase-Antwort der fest verdrahtete Fallback-Titel auf.
  useEffect(() => {
    const title = settings?.site_title?.trim();
    if (!title) return;
    document.title = title;
    try {
      localStorage.setItem("site_title", title);
    } catch {
      /* Private Mode: dann eben ohne Spiegel */
    }
  }, [settings?.site_title]);

  // Favicon der Seite setzen (vom Profil-Tab im Admin pflegbar)
  useEffect(() => {
    const href = settings?.favicon;
    if (!href) return;
    let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = href;
    try {
      localStorage.setItem("site_favicon", href);
    } catch {
      /* siehe oben */
    }
  }, [settings?.favicon]);

  // Eine im Admin gewaehlte Schrift (theme_font) liegt in der Datenbank, im
  // index.html sind aber nur die Standardschriften verlinkt. Ohne das
  // Nachladen faellt z. B. "Source Sans Pro" still auf die Systemschrift
  // zurueck. Fehlt der Key, passiert nichts (heutiges Verhalten).
  useEffect(() => {
    const font = settings?.theme_font?.trim();
    if (!font || GENERIC_FONT_FAMILIES.has(font.toLowerCase())) return;
    const id = `google-font-${font.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(
      /%20/g,
      "+"
    )}&display=swap`;
    document.head.appendChild(link);
  }, [settings?.theme_font]);

  // Hintergrund-/Card-Farben spiegeln (analog site_title), damit das statische
  // Geraest in index.html schon vor dem ersten Paint im richtigen Theme
  // erscheint statt als weisse Leerflaeche.
  useEffect(() => {
    if (!settings) return;
    try {
      if (settings.theme_background) {
        localStorage.setItem("site_theme_background", settings.theme_background);
      }
      if (settings.theme_card_bg) {
        localStorage.setItem("site_theme_card_bg", settings.theme_card_bg);
      }
    } catch {
      /* Private Mode: dann eben ohne Spiegel */
    }
  }, [settings]);

  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;

    // Background color
    const bg = settings.theme_background;
    if (bg) {
      const hsl = hexToHsl(bg);
      if (hsl) {
        root.style.setProperty("--background", hsl);
        root.style.setProperty("--obsidian", hsl);
        // Base fallbacks just in case
        root.style.setProperty("--secondary", adjustLightness(hsl, 7));
        root.style.setProperty("--muted", adjustLightness(hsl, 10));
      }
    }

    // Text color
    const text = settings.theme_text;
    if (text) {
      const hsl = hexToHsl(text);
      if (hsl) {
        root.style.setProperty("--foreground", hsl);
        // We guess muted foreground is slightly lighter/darker depending on theme, 
        // but passing it as an opacity might be safer. For now just use standard text.
        root.style.setProperty("--muted-foreground", hsl); 
      }
    }

    // Card background
    const cardBg = settings.theme_card_bg;
    if (cardBg) {
      const hsl = hexToHsl(cardBg);
      if (hsl) {
        root.style.setProperty("--card", hsl);
        root.style.setProperty("--surface", hsl);
        root.style.setProperty("--popover", hsl);
      }
    } else if (bg) {
        const bgHsl = hexToHsl(bg);
        if (bgHsl) {
          root.style.setProperty("--card", adjustLightness(bgHsl, 4));
          root.style.setProperty("--surface", adjustLightness(bgHsl, 4));
          root.style.setProperty("--popover", adjustLightness(bgHsl, 4));
        }
    }

    // Card text
    const cardText = settings.theme_card_text;
    if (cardText) {
      const hsl = hexToHsl(cardText);
      if (hsl) {
        root.style.setProperty("--card-foreground", hsl);
        root.style.setProperty("--popover-foreground", hsl);
      }
    }

    // Textfarbe der Link-Karten-Titel. Eigener, optionaler Key (der bestehende
    // theme_card_text wirkt im Ist-Code nur auf --card-foreground, das die
    // Karten nicht nutzen). Fehlt der Key, greift in .link-card weiterhin
    // --foreground - also exakt das bisherige Verhalten.
    const linkCardText = settings.link_card_text;
    if (linkCardText) {
      const hsl = hexToHsl(linkCardText);
      if (hsl) {
        root.style.setProperty("--link-card-text", hsl);
      }
    }

    // Hover/Accent color
    const accent = settings.theme_accent;
    if (accent) {
      const hsl = hexToHsl(accent);
      if (hsl) {
        root.style.setProperty("--accent", hsl);
        root.style.setProperty("--ring", hsl);
        root.style.setProperty("--surface-hover", hsl);
        root.style.setProperty("--stroke-hover", hsl);
      }
    } else if (bg) {
        const bgHsl = hexToHsl(bg);
        if (bgHsl) {
            root.style.setProperty("--surface-hover", adjustLightness(bgHsl, 7));
        }
    }

    // Card border radius
    const radius = settings.theme_radius;
    if (radius) {
      root.style.setProperty("--radius", radius);
    }

    // Font family
    const font = settings.theme_font;
    if (font) {
      root.style.setProperty("--font-body", font);
      root.style.fontFamily = `${font}, sans-serif`;
    }

    return () => {
      // Clean up inline styles on unmount
      root.style.removeProperty("--foreground");
      root.style.removeProperty("--muted-foreground");
      root.style.removeProperty("--card-foreground");
      root.style.removeProperty("--popover-foreground");
      root.style.removeProperty("--stroke-hover");
      root.style.removeProperty("--accent");
      root.style.removeProperty("--ring");
      root.style.removeProperty("--background");
      root.style.removeProperty("--obsidian");
      root.style.removeProperty("--card");
      root.style.removeProperty("--surface");
      root.style.removeProperty("--surface-hover");
      root.style.removeProperty("--secondary");
      root.style.removeProperty("--muted");
      root.style.removeProperty("--popover");
      root.style.removeProperty("--radius");
      root.style.removeProperty("--font-body");
      root.style.removeProperty("--link-card-text");
      root.style.fontFamily = "";
    };
  }, [settings]);

  return <>{children}</>;
}

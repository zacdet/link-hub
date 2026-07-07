// Zentrale Theme-Definitionen: Varianten + Werks-Standardfarben.

export type ThemeVariant = "standard" | "fluid" | "particles" | "minimal";

export const THEME_VARIANTS: { id: ThemeVariant; label: string }[] = [
  { id: "standard", label: "Standard" },
  { id: "fluid", label: "Fluid" },
  { id: "particles", label: "Particles" },
  { id: "minimal", label: "Minimal" },
];

// Ist die Variante eine 3D/WebGL-Variante (braucht Three.js-Hintergrund)?
export function is3DVariant(v: string | undefined): v is "fluid" | "particles" | "minimal" {
  return v === "fluid" || v === "particles" || v === "minimal";
}

// Werks-Standardfarben (Basis fuer den "Wiederherstellen"-Button)
export const DEFAULT_DESIGN = {
  theme_text: "#f2f2f2",
  theme_card_bg: "#1a1a1c",
  theme_card_text: "#f2f2f2",
  theme_accent: "#f2f2f2",
  theme_background: "#0d0d0e",
  theme_radius: "0.25rem",
  theme_font: "Hanken Grotesk",
} as const;

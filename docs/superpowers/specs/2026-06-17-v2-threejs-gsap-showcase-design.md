# `/v2` — Three.js + GSAP Linktree Showcase (Prototyp)

**Datum:** 2026-06-17
**Status:** Design abgesegnet, lokaler Prototyp (nicht für Live-Deploy)

## Ziel
Eine experimentelle, "award-winning" Variante der Linktree-Seite zum lokalen
Testen — mit Three.js (WebGL) Hintergründen und GSAP-Animationen. Dient dem
visuellen Vergleich mehrerer Stilrichtungen, ohne die Live-Homepage zu berühren.

## Scope & Isolation
- Neue, **lazy-geladene** Route `/v2` (nicht von der Live-Seite verlinkt).
- Three.js/GSAP landen nur im `/v2`-Chunk, nicht im Haupt-Bundle.
- Gesamter Code unter `src/pages/v2/`. `src/pages/Index.tsx` bleibt unverändert.
- Statische Demo-Platzhalterdaten (keine Supabase-Anbindung).

## Aufbau
- **Varianten-Umschalter** oben (Pills: Fluid / Particles / Minimal), wechselt
  die Szene live.
- Gemeinsamer Inhalt je Variante: Profil-Header (Avatar/Name/Bio) + ~5 Demo-Links
  (gemischte Typen) + dezente "developed by zacdet"-Watermark.
- Nur Hintergrund + Entrance/Interaktion unterscheiden sich.

## Varianten
1. **Fluid/Shader** — Vollbild-Plane mit Custom-Fragment-Shader (domain-warped
   Noise-Gradient, dunkle Palette + Accent-Glow). Glassmorphism-Cards,
   GSAP-Staffel-Entrance, magnetic hover.
2. **Particles** — Three.js Points-Feld (~mehrere tausend) mit Maus-Parallax/
   Tiefe und sanftem Drift. Cards schweben mit Tiefen-Schatten darüber.
3. **Minimal + Magnetic** — Reduziert: feine Tiefe/Fog, GSAP magnetic buttons,
   weiche Mikro-Interaktionen, edle Typografie.

## Tech
- Neue Deps: `three`, `@react-three/fiber`, `@react-three/drei`, `gsap`,
  `@react-three/postprocessing` (Bloom/Glow).
- Route in `App.tsx` via `React.lazy` + `Suspense`.

## Qualität / Nicht-Funktionales
- `prefers-reduced-motion` respektieren (Animationen/Drift reduzieren).
- `devicePixelRatio` cappen (max 2) für Performance.
- Sauberes Cleanup von Three.js-Ressourcen bei Unmount/Variantenwechsel.
- Mobile: Partikelzahl/DPR reduzieren.

## Dateien (geplant)
- `src/pages/v2/V2.tsx` — Page, Variantenstate, Layout, Switcher
- `src/pages/v2/demoData.ts` — Demo-Profil + Demo-Links
- `src/pages/v2/LinkList.tsx` — gemeinsame Card-Liste (Glassmorphism)
- `src/pages/v2/variants/FluidScene.tsx`
- `src/pages/v2/variants/ParticlesScene.tsx`
- `src/pages/v2/variants/MinimalScene.tsx`
- ggf. `src/pages/v2/shaders/` für GLSL

## Lokal testen
`npm run dev` → `http://localhost:8080/v2`

## Bewusst weggelassen (YAGNI)
- Keine DB-/Admin-Anbindung, keine Persistenz, kein Deploy-Hook.
- Variante "rotierendes 3D-Vinyl" (#3 aus der Auswahl) nicht enthalten.

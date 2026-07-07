import { lazy, Suspense } from "react";
import { DEFAULT_DESIGN, type ThemeVariant } from "@/lib/themeDefaults";

// Three.js wird nur geladen, wenn wirklich ein 3D-Theme aktiv ist.
const FluidScene = lazy(() => import("@/pages/v2/variants/FluidScene"));
const ParticlesScene = lazy(() => import("@/pages/v2/variants/ParticlesScene"));
const MinimalScene = lazy(() => import("@/pages/v2/variants/MinimalScene"));

const reduced =
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function ThemedBackground({
  variant,
  accent,
  background,
}: {
  variant: ThemeVariant;
  accent?: string;
  background?: string;
}) {
  if (variant === "standard") return null;

  const acc = accent || DEFAULT_DESIGN.theme_accent;
  const bg = background || DEFAULT_DESIGN.theme_background;

  return (
    <Suspense fallback={null}>
      {variant === "fluid" && <FluidScene reduced={reduced} accent={acc} />}
      {variant === "particles" && (
        <ParticlesScene reduced={reduced} accent={acc} background={bg} />
      )}
      {variant === "minimal" && (
        <MinimalScene reduced={reduced} accent={acc} background={bg} />
      )}
    </Suspense>
  );
}

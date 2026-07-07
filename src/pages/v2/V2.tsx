import { useState } from "react";
import { demoProfile } from "./demoData";
import { LinkList } from "./LinkList";
import FluidScene from "./variants/FluidScene";
import ParticlesScene from "./variants/ParticlesScene";
import MinimalScene from "./variants/MinimalScene";
import "./v2.css";

type Variant = "fluid" | "particles" | "minimal";

const VARIANTS: { id: Variant; label: string }[] = [
  { id: "fluid", label: "Fluid" },
  { id: "particles", label: "Particles" },
  { id: "minimal", label: "Minimal" },
];

const reduced =
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function V2() {
  const [variant, setVariant] = useState<Variant>("fluid");

  return (
    <div className="v2" data-variant={variant}>
      {/* WebGL-Hintergrund – Wechsel unmountet die alte Canvas sauber */}
      {variant === "fluid" && <FluidScene reduced={reduced} />}
      {variant === "particles" && <ParticlesScene reduced={reduced} />}
      {variant === "minimal" && <MinimalScene reduced={reduced} />}

      <div className="v2-grain" />
      <div className="v2-vignette" />

      <nav className="v2-switch" aria-label="Design-Variante">
        {VARIANTS.map((v) => (
          <button
            key={v.id}
            data-active={variant === v.id}
            onClick={() => setVariant(v.id)}
          >
            {v.label}
          </button>
        ))}
      </nav>

      <div className="v2-content">
        <header className="v2-header">
          <div className="v2-avatar">
            <img src={demoProfile.image} alt={demoProfile.name} />
          </div>
          <h1 className="v2-name">
            BreFaK <em>’26</em>
          </h1>
          <p className="v2-bio">{demoProfile.bio}</p>
        </header>

        <LinkList key={variant} />

        <footer className="v2-watermark">developed by zacdet</footer>
      </div>
    </div>
  );
}

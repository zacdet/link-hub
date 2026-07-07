import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { demoLinks, TYPE_LABEL, type DemoLink } from "./demoData";

const prefersReduced =
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Arrow({ type }: { type: DemoLink["type"] }) {
  if (type === "music") {
    return (
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none">
        <path d="M8 5v14l11-7L8 5z" fill="currentColor" />
      </svg>
    );
  }
  if (type === "document") {
    return (
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M12 4v12m0 0l-4-4m4 4l4-4M5 20h14" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M5 12h13m0 0l-5-5m5 5l-5 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LinkList() {
  const listRef = useRef<HTMLDivElement>(null);

  // GSAP-Entrance: Cards gestaffelt einfliegen
  useEffect(() => {
    if (!listRef.current) return;
    const cards = Array.from(listRef.current.querySelectorAll<HTMLElement>(".v2-card"));
    if (prefersReduced) {
      gsap.set(cards, { opacity: 1, y: 0 });
      return;
    }
    const ctx = gsap.context(() => {
      gsap.from(cards, {
        opacity: 0,
        y: 26,
        filter: "blur(6px)",
        duration: 0.9,
        ease: "power3.out",
        stagger: 0.08,
        delay: 0.15,
      });
    });
    return () => ctx.revert();
  }, []);

  // Magnetic hover + Glanz-Position pro Card
  const handleMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (prefersReduced) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    el.style.setProperty("--mx", `${relX}px`);
    el.style.setProperty("--my", `${relY}px`);
    const mx = (relX / rect.width - 0.5) * 10;
    const my = (relY / rect.height - 0.5) * 8;
    gsap.to(el, { x: mx, y: my, duration: 0.5, ease: "power2.out" });
  };

  const handleLeave = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (prefersReduced) return;
    gsap.to(e.currentTarget, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1, 0.5)" });
  };

  return (
    <div className="v2-links" ref={listRef}>
      {demoLinks.map((link) => (
        <a
          key={link.id}
          href={link.url}
          className="v2-card"
          onPointerMove={handleMove}
          onPointerLeave={handleLeave}
          onClick={(e) => e.preventDefault()}
        >
          <span>
            <span className="v2-card-label">{TYPE_LABEL[link.type]}</span>
            <span className="v2-card-title">{link.title}</span>
            {link.subtitle && <span className="v2-card-sub">{link.subtitle}</span>}
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            {link.meta && <span className="v2-card-meta">{link.meta}</span>}
            <span className="v2-card-arrow">
              <Arrow type={link.type} />
            </span>
          </span>
        </a>
      ))}
    </div>
  );
}

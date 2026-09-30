import type { Database } from "@/integrations/supabase/types";

type Link = Database["public"]["Tables"]["links"]["Row"];

export function StandardLinkCard({ link }: { link: Link }) {
  return (
    <a
      href={link.url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="link-card group py-3 px-4 flex justify-between items-center"
    >
      <div className="flex flex-col">
        <span className="font-mono-label text-muted-foreground mb-1">LINK</span>
        {/* Farbe kommt aus .link-card (src/index.css), damit der optionale
            Key link_card_text greift und ohne ihn exakt --foreground gilt. */}
        <h3 className="text-base font-medium">{link.title}</h3>
        {link.subtitle && (
          <p className="text-xs text-muted-foreground mt-1">{link.subtitle}</p>
        )}
      </div>
      <div className="text-xs tracking-widest text-muted-foreground group-hover:text-foreground transition-colors">
        →
      </div>
    </a>
  );
}

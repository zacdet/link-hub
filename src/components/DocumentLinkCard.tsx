import type { Database } from "@/integrations/supabase/types";

type Link = Database["public"]["Tables"]["links"]["Row"];

export function DocumentLinkCard({ link }: { link: Link }) {
  const target = link.file_url || link.url;

  return (
    <a
      href={target ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="link-card group py-3 px-4 flex justify-between items-center"
    >
      <div className="flex flex-col">
        <span className="font-mono-label text-muted-foreground mb-1">
          PDF DOKUMENT
        </span>
        <h3 className="text-base font-medium text-foreground">{link.title}</h3>
        {(link.subtitle || link.file_size) && (
          <div className="flex gap-3 mt-1">
            {link.file_size && (
              <span className="text-xs text-muted-foreground tabular-nums">
                PDF • {link.file_size}
              </span>
            )}
            {link.subtitle && (
              <span className="text-xs text-muted-foreground italic">
                {link.subtitle}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="size-5 border-b-2 border-r-2 border-muted-foreground group-hover:border-foreground transition-colors -rotate-45" />
    </a>
  );
}

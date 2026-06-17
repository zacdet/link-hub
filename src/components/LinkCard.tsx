import type { Database } from "@/integrations/supabase/types";
import { MusicLinkCard } from "./MusicLinkCard";
import { DocumentLinkCard } from "./DocumentLinkCard";
import { StandardLinkCard } from "./StandardLinkCard";
import { TimerLinkCard } from "./TimerLinkCard";

type Link = Database["public"]["Tables"]["links"]["Row"];

export function LinkCard({ link }: { link: Link }) {
  switch (link.type) {
    case "music":
      return <MusicLinkCard link={link} />;
    case "document":
      return <DocumentLinkCard link={link} />;
    case "timer":
      return <TimerLinkCard link={link} />;
    case "link":
    default:
      return <StandardLinkCard link={link} />;
  }
}

import { useState, useRef, useEffect } from "react";
import { VinylRecord } from "./VinylRecord";
import type { Database } from "@/integrations/supabase/types";

type Link = Database["public"]["Tables"]["links"]["Row"];

function isSpotifyUrl(url: string | null): boolean {
  if (!url) return false;
  return url.includes("spotify.com") || url.includes("spotify:");
}

function getSpotifyEmbedUrl(url: string): string {
  // Convert open.spotify.com/track/xxx to embed URL
  const match = url.match(/spotify\.com\/(track|album|playlist|episode)\/([a-zA-Z0-9]+)/);
  if (match) {
    return `https://open.spotify.com/embed/${match[1]}/${match[2]}?utm_source=generator&theme=0`;
  }
  return url;
}

export function MusicLinkCard({ link }: { link: Link }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [coverUrl, setCoverUrl] = useState<string | undefined>();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const spotify = isSpotifyUrl(link.url);

  // Fetch Spotify cover art via oEmbed
  useEffect(() => {
    if (!spotify || !link.url) return;
    fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(link.url)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.thumbnail_url) setCoverUrl(data.thumbnail_url);
      })
      .catch(() => {});
  }, [link.url, spotify]);

  const handleClick = () => {
    if (spotify && link.url) {
      window.open(link.url, "_blank", "noopener");
      return;
    }

    if (!link.file_url && !link.url) return;

    if (!audioRef.current) {
      audioRef.current = new Audio(link.file_url || link.url || "");
      audioRef.current.addEventListener("ended", () => setIsPlaying(false));
    }

    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  return (
    <div
      className="link-card group relative py-3 px-4 flex flex-col gap-2 overflow-hidden"
      onClick={handleClick}
    >
      <div className="flex justify-between items-start">
        <div className="flex flex-col">
          <span className="font-mono-label text-muted-foreground mb-1">
            {spotify ? "SPOTIFY" : "AUDIO"}
          </span>
          {/* Farbe kommt aus .link-card (src/index.css), damit der optionale
              Key link_card_text greift und ohne ihn exakt --foreground gilt. */}
          <h3 className="text-base font-medium">{link.title}</h3>
          {(link.subtitle || link.duration) && (
            <p className="text-muted-foreground text-sm mt-1">
              {link.subtitle}
              {link.subtitle && link.duration ? " • " : ""}
              {link.duration}
            </p>
          )}
        </div>
        <div className="size-10 flex items-center justify-center bg-background border border-border group-hover:bg-foreground group-hover:text-background transition-colors">
          <span className="text-xs font-mono font-bold">
            {spotify ? "OPEN" : isPlaying ? "STOP" : "PLAY"}
          </span>
        </div>
      </div>
      <VinylRecord coverUrl={coverUrl} isPlaying={isPlaying || spotify} />
    </div>
  );
}

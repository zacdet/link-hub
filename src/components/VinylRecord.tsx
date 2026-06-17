import { useState, useEffect } from "react";

interface VinylRecordProps {
  coverUrl?: string;
  isPlaying: boolean;
}

export function VinylRecord({ coverUrl, isPlaying }: VinylRecordProps) {
  return (
    <div className="flex items-center justify-center py-2">
      <div
        className={`relative size-28 rounded-full border-2 border-border ${
          isPlaying ? "animate-[spin_3s_linear_infinite]" : ""
        }`}
        style={{ animationDuration: "3s" }}
      >
        {/* Vinyl grooves */}
        <div className="absolute inset-0 rounded-full bg-gradient-to-br from-[hsl(0,0%,12%)] to-[hsl(0,0%,8%)]" />
        <div className="absolute inset-[6px] rounded-full border border-[hsl(0,0%,18%)]" />
        <div className="absolute inset-[12px] rounded-full border border-[hsl(0,0%,15%)]" />
        <div className="absolute inset-[18px] rounded-full border border-[hsl(0,0%,18%)]" />
        <div className="absolute inset-[24px] rounded-full border border-[hsl(0,0%,15%)]" />

        {/* Cover art / label */}
        <div className="absolute inset-[28px] rounded-full overflow-hidden border border-[hsl(0,0%,20%)]">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt="Cover"
              className="size-full object-cover"
            />
          ) : (
            <div className="size-full bg-gradient-to-br from-muted to-card flex items-center justify-center">
              <span className="text-[8px] font-mono-label text-muted-foreground">
                ♪
              </span>
            </div>
          )}
        </div>

        {/* Center hole */}
        <div className="absolute inset-1/2 -translate-x-1/2 -translate-y-1/2 size-2 rounded-full bg-background border border-border" />
      </div>
    </div>
  );
}

import { useState, useEffect } from "react";
import type { Database } from "@/integrations/supabase/types";

type Link = Database["public"]["Tables"]["links"]["Row"];

export function TimerLinkCard({ link }: { link: Link }) {
  const [timeLeft, setTimeLeft] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  } | null>(null);

  useEffect(() => {
    if (!link.target_date) return;

    const calculateTimeLeft = () => {
      const difference = new Date(link.target_date!).getTime() - new Date().getTime();
      
      if (difference <= 0) {
        setTimeLeft(null);
        return;
      }

      setTimeLeft({
        days: Math.floor(difference / (1000 * 60 * 60 * 24)),
        hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((difference / 1000 / 60) % 60),
        seconds: Math.floor((difference / 1000) % 60),
      });
    };

    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 1000);

    return () => clearInterval(timer);
  }, [link.target_date]);

  const handleClick = () => {
    if (link.url) window.open(link.url, "_blank", "noopener");
  };

  return (
    <div
      className="link-card group py-4 px-5 flex flex-col"
      onClick={handleClick}
    >
      <div className="flex justify-between items-start mb-4">
        <div className="flex flex-col">
          <span className="font-mono-label text-muted-foreground mb-1 uppercase">TIMER</span>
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
      </div>
      
      {timeLeft ? (
        <div className="grid grid-cols-4 gap-2 text-center border-t border-border/50 pt-4">
          <div className="flex flex-col">
            <span className="text-lg font-bold leading-tight tabular-nums">{timeLeft.days}</span>
            <span className="text-[10px] font-mono-label text-muted-foreground uppercase">Tage</span>
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold leading-tight tabular-nums">{timeLeft.hours.toString().padStart(2, '0')}</span>
            <span className="text-[10px] font-mono-label text-muted-foreground uppercase">Std</span>
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold leading-tight tabular-nums">{timeLeft.minutes.toString().padStart(2, '0')}</span>
            <span className="text-[10px] font-mono-label text-muted-foreground uppercase">Min</span>
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold leading-tight tabular-nums">{timeLeft.seconds.toString().padStart(2, '0')}</span>
            <span className="text-[10px] font-mono-label text-muted-foreground uppercase">Sek</span>
          </div>
        </div>
      ) : (
        <div className="text-center py-2 border-t border-border/50 pt-4">
          <span className="font-mono-label text-muted-foreground text-xs uppercase">ABGELAUFEN</span>
        </div>
      )}
    </div>
  );
}

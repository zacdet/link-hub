import { useEffect, useRef, useState } from "react";

interface AudioWaveformProps {
  audioUrl?: string;
  isPlaying: boolean;
  onToggle: () => void;
}

const BAR_COUNT = 40;

export function AudioWaveform({ audioUrl, isPlaying, onToggle }: AudioWaveformProps) {
  const [heights, setHeights] = useState<number[]>([]);

  useEffect(() => {
    // Generate random static heights for the waveform
    const bars = Array.from({ length: BAR_COUNT }, () => Math.random() * 0.8 + 0.2);
    setHeights(bars);
  }, []);

  return (
    <div className="flex items-end gap-[2px] h-12 w-full">
      {heights.map((h, i) => (
        <div
          key={i}
          className={`waveform-bar transition-all duration-300 ${
            isPlaying ? "animate-pulse" : ""
          }`}
          style={{ height: `${h * 100}%`, flex: 1 }}
        />
      ))}
    </div>
  );
}

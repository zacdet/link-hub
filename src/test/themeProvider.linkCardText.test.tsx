import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { ThemeProvider } from "@/components/ThemeProvider";

// Optionaler Key link_card_text: steuert --link-card-text, das in
// src/index.css fuer .link-card mit Fallback auf --foreground gelesen wird.
// Fehlt der Key, darf die CSS-Variable nicht gesetzt werden (heutiges
// Verhalten fuer die Bestands-Instanz link-hub).

const useSiteSettings = vi.fn();

vi.mock("@/hooks/useLinks", () => ({
  useSiteSettings: () => useSiteSettings(),
}));

beforeEach(() => {
  document.documentElement.style.removeProperty("--link-card-text");
});

describe("ThemeProvider: link_card_text", () => {
  it("setzt --link-card-text aus dem Key link_card_text", () => {
    useSiteSettings.mockReturnValue({ data: { link_card_text: "#1c2630" } });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(document.documentElement.style.getPropertyValue("--link-card-text")).toBe(
      "210 26% 15%"
    );
  });

  it("setzt --link-card-text nicht ohne den Key", () => {
    useSiteSettings.mockReturnValue({ data: { theme_card_text: "#1c2630" } });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(document.documentElement.style.getPropertyValue("--link-card-text")).toBe("");
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { ThemeProvider } from "@/components/ThemeProvider";

// theme_font liegt in den site_settings; die Standardschriften stehen in
// index.html. Eine andere Schrift (z. B. "Source Sans Pro") muss nachgeladen
// werden, sonst faellt sie still auf die Systemschrift zurueck.

const useSiteSettings = vi.fn();

vi.mock("@/hooks/useLinks", () => ({
  useSiteSettings: () => useSiteSettings(),
}));

function fontLinks() {
  return Array.from(
    document.head.querySelectorAll<HTMLLinkElement>("link[id^='google-font-']")
  );
}

beforeEach(() => {
  fontLinks().forEach((l) => l.remove());
});

afterEach(() => {
  fontLinks().forEach((l) => l.remove());
});

describe("ThemeProvider: theme_font nachladen", () => {
  it("laedt ein Google-Font fuer eine konkrete Schriftfamilie", () => {
    useSiteSettings.mockReturnValue({ data: { theme_font: "Source Sans Pro" } });
    render(<ThemeProvider>x</ThemeProvider>);

    const links = fontLinks();
    expect(links).toHaveLength(1);
    expect(links[0].rel).toBe("stylesheet");
    expect(links[0].href).toContain("fonts.googleapis.com/css2");
    expect(links[0].href).toContain("family=Source+Sans+Pro");
  });

  it("laedt nichts ohne theme_font", () => {
    useSiteSettings.mockReturnValue({ data: {} });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(fontLinks()).toHaveLength(0);
  });

  it("laedt generische CSS-Familien nicht nach", () => {
    useSiteSettings.mockReturnValue({ data: { theme_font: "sans-serif" } });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(fontLinks()).toHaveLength(0);
  });

  it("laedt dieselbe Schrift nur einmal", () => {
    useSiteSettings.mockReturnValue({ data: { theme_font: "Source Sans Pro" } });
    const { unmount } = render(<ThemeProvider>x</ThemeProvider>);
    unmount();
    render(<ThemeProvider>x</ThemeProvider>);
    expect(fontLinks()).toHaveLength(1);
  });
});

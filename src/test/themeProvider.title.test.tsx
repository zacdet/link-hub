import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { ThemeProvider } from "@/components/ThemeProvider";

const useSiteSettings = vi.fn();

vi.mock("@/hooks/useLinks", () => ({
  useSiteSettings: () => useSiteSettings(),
}));

describe("ThemeProvider: Tab-Titel", () => {
  beforeEach(() => {
    document.title = "Standardtitel aus index.html";
  });

  it("setzt den Browser-Tab-Titel aus site_title", () => {
    useSiteSettings.mockReturnValue({ data: { site_title: "BreFaK Links" } });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(document.title).toBe("BreFaK Links");
  });

  it("behaelt den Standardtitel, wenn site_title leer oder nicht gesetzt ist", () => {
    useSiteSettings.mockReturnValue({ data: { site_title: "   " } });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(document.title).toBe("Standardtitel aus index.html");

    useSiteSettings.mockReturnValue({ data: {} });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(document.title).toBe("Standardtitel aus index.html");
  });
});

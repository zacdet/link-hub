import { describe, it, expect } from "vitest";
import { parseFooterLinks } from "@/lib/footerLinks";

describe("parseFooterLinks", () => {
  it("liest label/url-Paare aus dem JSON-String", () => {
    const raw = JSON.stringify([
      { label: "Impressum", url: "https://example.org/impressum/" },
      { label: "Datenschutz", url: "https://example.org/datenschutz/" },
    ]);
    expect(parseFooterLinks(raw)).toEqual([
      { label: "Impressum", url: "https://example.org/impressum/" },
      { label: "Datenschutz", url: "https://example.org/datenschutz/" },
    ]);
  });

  it("liefert leer bei fehlendem/leerem Wert oder kaputtem JSON", () => {
    expect(parseFooterLinks(undefined)).toEqual([]);
    expect(parseFooterLinks(null)).toEqual([]);
    expect(parseFooterLinks("")).toEqual([]);
    expect(parseFooterLinks("   ")).toEqual([]);
    expect(parseFooterLinks("{kaputt")).toEqual([]);
    expect(parseFooterLinks("\"kein array\"")).toEqual([]);
    expect(parseFooterLinks("{}")).toEqual([]);
  });

  it("überspringt Eintraege ohne brauchbares label/url", () => {
    const raw = JSON.stringify([
      { label: "Ok", url: "https://example.org" },
      { label: "", url: "https://example.org" },
      { label: "Ohne Url", url: "" },
      { url: "https://example.org" },
      { label: "Falscher Typ", url: 42 },
      null,
      "nur ein string",
    ]);
    expect(parseFooterLinks(raw)).toEqual([
      { label: "Ok", url: "https://example.org" },
    ]);
  });

  it("trimmt label und url", () => {
    const raw = JSON.stringify([{ label: "  Kontakt  ", url: " https://example.org/k " }]);
    expect(parseFooterLinks(raw)).toEqual([
      { label: "Kontakt", url: "https://example.org/k" },
    ]);
  });
});

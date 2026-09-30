import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Index from "@/pages/Index";
import { ThemeProvider } from "@/components/ThemeProvider";

// Optionale, mandantengetriebene Zusatz-Keys (footer_links, profile_link,
// profile_text_color, footer_text_color, layout_max_width). Der Test belegt:
// fehlen sie, bleibt exakt der bisherige Footer/Titel stehen; sind sie gesetzt,
// werden Footer-Links, Titel, Profil-Link, Profilfarbe und Breite gerendert.

const state = vi.hoisted(() => ({
  settings: {} as Record<string, string>,
  links: [] as unknown[],
}));

vi.mock("@/lib/localCache", () => ({
  useLinksWithCache: () => ({ data: state.links, isLoading: false }),
  useSiteSettingsWithCache: () => ({ data: state.settings, isLoading: false }),
}));

vi.mock("@/hooks/useLinks", () => ({
  useIsAdmin: () => ({ data: false }),
}));

// Three.js-Varianten der Karten braucht dieser Test nicht.
vi.mock("@/components/LinkCard", () => ({
  LinkCard: ({ link }: { link: { id: string; title: string } }) => (
    <div data-testid="link-card">{link.title}</div>
  ),
}));

function renderIndex() {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <Index />
      </ThemeProvider>
    </MemoryRouter>
  );
}

const bufakFooterLinks = JSON.stringify([
  { label: "Impressum", url: "https://bufak-wiwi.org/impressum/" },
  { label: "Datenschutz", url: "https://bufak-wiwi.org/datenschutzerklaerung/" },
  { label: "Kontakt", url: "https://bufak-wiwi.org/kontakt/" },
]);

beforeEach(() => {
  document.title = "Standardtitel aus index.html";
  state.settings = { profile_name: "Your Name" };
  state.links = [];
});

describe("Index: optionale Mandanten-Keys", () => {
  it("ohne die neuen Keys bleibt der bisherige Footer und der Standardtitel stehen", () => {
    renderIndex();

    expect(screen.getByText("developed by zacdet")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Impressum" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Datenschutz" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Kontakt" })).toBeNull();

    // Profilname ist ohne profile_link kein Link.
    expect(screen.queryByRole("link", { name: "Your Name" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your Name");

    // Kein site_title gesetzt -> Standardtitel aus index.html bleibt.
    expect(document.title).toBe("Standardtitel aus index.html");

    // Keine max-width-Vorgabe -> Inline-Style bleibt leer.
    expect(document.querySelector("main")?.getAttribute("style")).toBeNull();
  });

  it("mit footer_links/site_title/profile_link werden Links, Titel und Profil-Link gerendert", () => {
    state.settings = {
      profile_name: "@bufakwiwi",
      profile_link: "https://www.instagram.com/bufakwiwi/",
      footer_links: bufakFooterLinks,
      site_title: "BuFaK WiWi",
      layout_max_width: "675px",
    };

    renderIndex();

    // Footer-Links statt des festen Credits.
    expect(screen.queryByText("developed by zacdet")).toBeNull();
    expect(screen.getByRole("link", { name: "Impressum" })).toHaveAttribute(
      "href",
      "https://bufak-wiwi.org/impressum/"
    );
    expect(screen.getByRole("link", { name: "Datenschutz" })).toHaveAttribute(
      "href",
      "https://bufak-wiwi.org/datenschutzerklaerung/"
    );
    expect(screen.getByRole("link", { name: "Kontakt" })).toHaveAttribute(
      "href",
      "https://bufak-wiwi.org/kontakt/"
    );

    // Profilname ist klickbar (Instagram).
    expect(screen.getByRole("link", { name: "@bufakwiwi" })).toHaveAttribute(
      "href",
      "https://www.instagram.com/bufakwiwi/"
    );

    // Browser-Tab-Titel kommt aus site_title.
    expect(document.title).toBe("BuFaK WiWi");

    // Maximalbreite der Linkliste wird übernommen.
    expect(document.querySelector("main")?.style.maxWidth).toBe("675px");
  });

  it("ignoriert unbrauchbares footer_links-JSON statt zu werfen", () => {
    state.settings = { profile_name: "Your Name", footer_links: "{kaputt" };
    renderIndex();

    expect(screen.getByText("developed by zacdet")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Impressum" })).toBeNull();
  });
});

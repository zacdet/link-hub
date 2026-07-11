import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Admin from "@/pages/Admin";

const updateSetting = vi.fn().mockResolvedValue(undefined);

// Stabile Referenzen: useEffect([settings]) im Admin wuerde State sonst bei jedem Render zuruecksetzen
const settings = { site_title: "Alter Titel" };
const settingsQuery = { data: settings };
const links: unknown[] = [];
const linksQuery = { data: links };

vi.mock("@/hooks/useLinks", () => ({
  useLinks: () => linksQuery,
  useSiteSettings: () => settingsQuery,
  useIsAdmin: () => ({ data: true, isLoading: false }),
  useUpsertLink: () => ({ mutateAsync: vi.fn() }),
  useDeleteLink: () => ({ mutateAsync: vi.fn() }),
  useUpdateSetting: () => ({ mutateAsync: updateSetting }),
  useUpdateLinksOrder: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: {} } }) } },
}));

describe("Admin: Tab-Titel im Profil-Tab", () => {
  it("laedt site_title und speichert Aenderungen unter dem Key site_title", async () => {
    render(
      <MemoryRouter>
        <Admin />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText("PROFIL"));

    const input = await screen.findByDisplayValue("Alter Titel");
    fireEvent.change(input, { target: { value: "Neuer Tab-Titel" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));

    await waitFor(() =>
      expect(updateSetting).toHaveBeenCalledWith({
        key: "site_title",
        value: "Neuer Tab-Titel",
      })
    );
  });
});

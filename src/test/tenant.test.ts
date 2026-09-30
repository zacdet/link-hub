import { describe, it, expect } from "vitest";
import { resolveTenantId, TENANT_ID } from "@/lib/tenant";

describe("resolveTenantId", () => {
  it("fällt ohne Wert auf 'link-hub' zurück", () => {
    expect(resolveTenantId(undefined)).toBe("link-hub");
    expect(resolveTenantId(null)).toBe("link-hub");
    expect(resolveTenantId("")).toBe("link-hub");
    expect(resolveTenantId("   ")).toBe("link-hub");
  });

  it("trimmt gesetzte Werte", () => {
    expect(resolveTenantId("  baum-x  ")).toBe("baum-x");
    expect(resolveTenantId("zweiter-tree")).toBe("zweiter-tree");
  });

  it("kennt keine feste Tenant-Liste – jeder Wert ist zulässig", () => {
    expect(resolveTenantId("beliebiger-neuer-tree")).toBe("beliebiger-neuer-tree");
  });
});

describe("TENANT_ID", () => {
  it("spiegelt VITE_TENANT_ID (Default 'link-hub', wenn nicht gesetzt)", () => {
    // TENANT_ID ist der aufgelöste Modulwert. In der Testumgebung liest vite
    // die .env-Dateien des jeweiligen Ordners ein, deshalb darf hier kein
    // festes "link-hub" erwartet werden: der Ausdruck prüft dieselbe Regel,
    // die resolveTenantId oben für sich allein absichert.
    expect(TENANT_ID).toBe(resolveTenantId(import.meta.env.VITE_TENANT_ID));
  });
});

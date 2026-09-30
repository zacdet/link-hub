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
  it("ist ohne gesetzte VITE_TENANT_ID der Default 'link-hub'", () => {
    // In der Testumgebung ist VITE_TENANT_ID nicht gesetzt (nur .env.example).
    expect(TENANT_ID).toBe("link-hub");
  });
});

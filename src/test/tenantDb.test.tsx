import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TENANT_ID } from "@/lib/tenant";

// --- Supabase-Mock: protokolliert Tabellen, Operation und Filter ------------
type Recorded = {
  table: string;
  op: string;
  arg?: unknown;
  filters: [string, unknown][];
};

const mock = vi.hoisted(() => {
  const records: Recorded[] = [];

  function builder(table: string) {
    const rec: Recorded = { table, op: "", filters: [] };
    records.push(rec);
    const result = () => Promise.resolve({ data: [], error: null });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: () => {
        if (!rec.op) rec.op = "select";
        return b;
      },
      order: () => result(),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      insert: (arg: unknown) => {
        rec.op = "insert";
        rec.arg = arg;
        return b;
      },
      update: (arg: unknown) => {
        rec.op = "update";
        rec.arg = arg;
        return b;
      },
      upsert: (arg: unknown) => {
        rec.op = "upsert";
        rec.arg = arg;
        return b;
      },
      delete: () => {
        rec.op = "delete";
        return b;
      },
      eq: (col: string, val: unknown) => {
        rec.filters.push([col, val]);
        return b;
      },
      then: (onFulfilled: unknown, onRejected: unknown) =>
        result().then(onFulfilled as never, onRejected as never),
    };
    return b;
  }

  const getUser = vi.fn(async () => ({ data: { user: { id: "user-1" } } }));
  return { records, builder, getUser };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => mock.builder(table),
    auth: { getUser: mock.getUser },
  },
}));

// Imports erst nach dem Mock auflösen.
const { tenantSelect, tenantInsert, tenantUpsert, tenantUpdate, tenantDelete, tenantStoragePath } =
  await import("@/lib/tenantDb");
const { useLinks, useSiteSettings, useIsAdmin, useUpsertLink, useDeleteLink, useUpdateSetting } =
  await import("@/hooks/useLinks");

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mock.records.length = 0;
});

describe("tenantDb-Helfer setzen/filtern tenant_id", () => {
  it("tenantSelect filtert auf TENANT_ID", () => {
    tenantSelect("links");
    expect(mock.records[0].table).toBe("links");
    expect(mock.records[0].filters).toContainEqual(["tenant_id", TENANT_ID]);
  });

  it("tenantInsert setzt tenant_id", () => {
    tenantInsert("links", { title: "Neu" });
    const rec = mock.records[0];
    expect(rec.op).toBe("insert");
    expect(rec.arg).toMatchObject({ title: "Neu", tenant_id: TENANT_ID });
  });

  it("tenantUpsert setzt tenant_id in jeder Zeile", () => {
    tenantUpsert("links", [{ title: "A" }, { title: "B" }]);
    const arg = mock.records[0].arg as { tenant_id: string }[];
    expect(arg).toHaveLength(2);
    expect(arg.every((row) => row.tenant_id === TENANT_ID)).toBe(true);
  });

  it("tenantUpdate filtert auf TENANT_ID", () => {
    tenantUpdate("site_settings", { value: "x" });
    expect(mock.records[0].filters).toContainEqual(["tenant_id", TENANT_ID]);
  });

  it("tenantDelete filtert auf TENANT_ID", () => {
    tenantDelete("links");
    expect(mock.records[0].op).toBe("delete");
    expect(mock.records[0].filters).toContainEqual(["tenant_id", TENANT_ID]);
  });

  it("tenantStoragePath legt Dateien in den Mandantenordner", () => {
    expect(tenantStoragePath("123.png")).toBe(`${TENANT_ID}/123.png`);
  });
});

describe("Hooks gehen über die tenantDb-Helfer", () => {
  it("useLinks filtert die Links auf TENANT_ID", async () => {
    renderHook(() => useLinks(), { wrapper });
    await waitFor(() => {
      const rec = mock.records.find((r) => r.table === "links" && r.op === "select");
      expect(rec?.filters).toContainEqual(["tenant_id", TENANT_ID]);
    });
  });

  it("useSiteSettings filtert die Settings auf TENANT_ID", async () => {
    renderHook(() => useSiteSettings(), { wrapper });
    await waitFor(() => {
      const rec = mock.records.find((r) => r.table === "site_settings");
      expect(rec?.filters).toContainEqual(["tenant_id", TENANT_ID]);
    });
  });

  it("useIsAdmin prüft die Rolle nur für den eigenen Mandanten", async () => {
    const { result } = renderHook(() => useIsAdmin(), { wrapper });
    await waitFor(() => expect(result.current.data).toBe(false));
    const rec = mock.records.find((r) => r.table === "user_roles");
    expect(rec?.filters).toContainEqual(["tenant_id", TENANT_ID]);
    expect(rec?.filters).toContainEqual(["user_id", "user-1"]);
    expect(rec?.filters).toContainEqual(["role", "admin"]);
  });

  it("useUpsertLink setzt tenant_id beim Insert", async () => {
    const { result } = renderHook(() => useUpsertLink(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ title: "Neu" });
    });
    const rec = mock.records.find((r) => r.table === "links" && r.op === "insert");
    expect(rec?.arg).toMatchObject({ title: "Neu", tenant_id: TENANT_ID });
  });

  it("useUpsertLink filtert beim Update auf TENANT_ID", async () => {
    const { result } = renderHook(() => useUpsertLink(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: "link-1", title: "Geändert" });
    });
    const rec = mock.records.find((r) => r.table === "links" && r.op === "update");
    expect(rec?.filters).toContainEqual(["tenant_id", TENANT_ID]);
    expect(rec?.filters).toContainEqual(["id", "link-1"]);
  });

  it("useDeleteLink filtert auf TENANT_ID", async () => {
    const { result } = renderHook(() => useDeleteLink(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync("link-1");
    });
    const rec = mock.records.find((r) => r.table === "links" && r.op === "delete");
    expect(rec?.filters).toContainEqual(["tenant_id", TENANT_ID]);
  });

  it("useUpdateSetting filtert das Update und setzt tenant_id beim Insert", async () => {
    const { result } = renderHook(() => useUpdateSetting(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ key: "site_title", value: "Titel" });
    });
    const upd = mock.records.find((r) => r.table === "site_settings" && r.op === "update");
    expect(upd?.filters).toContainEqual(["tenant_id", TENANT_ID]);
    expect(upd?.filters).toContainEqual(["key", "site_title"]);

    const ins = mock.records.find((r) => r.table === "site_settings" && r.op === "insert");
    expect(ins?.arg).toMatchObject({ key: "site_title", value: "Titel", tenant_id: TENANT_ID });
  });
});

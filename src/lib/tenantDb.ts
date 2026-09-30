// Zentrale Mandanten-Helfer.
//
// Alle Zugriffe auf mandantengetrennte Tabellen laufen über diese Funktionen,
// damit der tenant_id-Filter nicht über die Codebasis verstreut ist. Ein
// Vitest-Check (src/test/tenantDb.noDirectFrom.test.ts) stellt sicher, dass
// außerhalb dieser Datei kein direktes `supabase.from("<mandantentabelle>")`
// mehr vorkommt.
//
// Warum so umständlich: postgrest-js leitet die Spaltentypen aus dem konkreten
// Tabellennamen ab. Ein generisches `supabase.from(table)` mit einem
// Union-Tabellentyp löst diese Ableitung nicht auf (der Spaltenname wird zum
// unauflösbaren Conditional). Deshalb je Tabelle eine typisierte Variante plus
// Überladungen nach außen — Aufrufer bekommen so weiterhin die exakten Typen.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { TENANT_ID } from "@/lib/tenant";

/** Tabellen, die pro Mandant getrennt sind (tenant_id NOT NULL). */
export type TenantTable = "links" | "site_settings" | "user_roles";
type Insert<T extends TenantTable> = Database["public"]["Tables"][T]["Insert"];
type Update<T extends TenantTable> = Database["public"]["Tables"][T]["Update"];

const linkSelect = () => supabase.from("links").select("*").eq("tenant_id", TENANT_ID);
const settingSelect = () => supabase.from("site_settings").select("*").eq("tenant_id", TENANT_ID);
const roleSelect = () => supabase.from("user_roles").select("*").eq("tenant_id", TENANT_ID);

const linkInsert = (row: Insert<"links">) =>
  supabase.from("links").insert({ ...row, tenant_id: TENANT_ID });
const settingInsert = (row: Insert<"site_settings">) =>
  supabase.from("site_settings").insert({ ...row, tenant_id: TENANT_ID });
const roleInsert = (row: Insert<"user_roles">) =>
  supabase.from("user_roles").insert({ ...row, tenant_id: TENANT_ID });

const linkUpsert = (rows: Insert<"links">[]) =>
  supabase.from("links").upsert(rows.map((row) => ({ ...row, tenant_id: TENANT_ID })));
const settingUpsert = (rows: Insert<"site_settings">[]) =>
  supabase
    .from("site_settings")
    .upsert(rows.map((row) => ({ ...row, tenant_id: TENANT_ID })));
const roleUpsert = (rows: Insert<"user_roles">[]) =>
  supabase.from("user_roles").upsert(rows.map((row) => ({ ...row, tenant_id: TENANT_ID })));

const linkUpdate = (patch: Update<"links">) =>
  supabase.from("links").update(patch).eq("tenant_id", TENANT_ID);
const settingUpdate = (patch: Update<"site_settings">) =>
  supabase.from("site_settings").update(patch).eq("tenant_id", TENANT_ID);
const roleUpdate = (patch: Update<"user_roles">) =>
  supabase.from("user_roles").update(patch).eq("tenant_id", TENANT_ID);

const linkDelete = () => supabase.from("links").delete().eq("tenant_id", TENANT_ID);
const settingDelete = () => supabase.from("site_settings").delete().eq("tenant_id", TENANT_ID);
const roleDelete = () => supabase.from("user_roles").delete().eq("tenant_id", TENANT_ID);

/**
 * SELECT auf eine mandantengetrennte Tabelle, bereits auf TENANT_ID gefiltert.
 * Weitere `.eq(...)`, `.order(...)` usw. können angehängt werden.
 */
export function tenantSelect(table: "links"): ReturnType<typeof linkSelect>;
export function tenantSelect(table: "site_settings"): ReturnType<typeof settingSelect>;
export function tenantSelect(table: "user_roles"): ReturnType<typeof roleSelect>;
export function tenantSelect(table: TenantTable) {
  switch (table) {
    case "links":
      return linkSelect();
    case "site_settings":
      return settingSelect();
    case "user_roles":
      return roleSelect();
  }
}

/** INSERT in eine mandantengetrennte Tabelle — setzt tenant_id automatisch. */
export function tenantInsert(
  table: "links",
  row: Insert<"links">,
): ReturnType<typeof linkInsert>;
export function tenantInsert(
  table: "site_settings",
  row: Insert<"site_settings">,
): ReturnType<typeof settingInsert>;
export function tenantInsert(
  table: "user_roles",
  row: Insert<"user_roles">,
): ReturnType<typeof roleInsert>;
export function tenantInsert(table: TenantTable, row: Insert<TenantTable>) {
  switch (table) {
    case "links":
      return linkInsert(row as Insert<"links">);
    case "site_settings":
      return settingInsert(row as Insert<"site_settings">);
    case "user_roles":
      return roleInsert(row as Insert<"user_roles">);
  }
}

/** UPSERT in eine mandantengetrennte Tabelle — setzt tenant_id je Zeile. */
export function tenantUpsert(
  table: "links",
  rows: Insert<"links">[],
): ReturnType<typeof linkUpsert>;
export function tenantUpsert(
  table: "site_settings",
  rows: Insert<"site_settings">[],
): ReturnType<typeof settingUpsert>;
export function tenantUpsert(
  table: "user_roles",
  rows: Insert<"user_roles">[],
): ReturnType<typeof roleUpsert>;
export function tenantUpsert(table: TenantTable, rows: Insert<TenantTable>[]) {
  switch (table) {
    case "links":
      return linkUpsert(rows as Insert<"links">[]);
    case "site_settings":
      return settingUpsert(rows as Insert<"site_settings">[]);
    case "user_roles":
      return roleUpsert(rows as Insert<"user_roles">[]);
  }
}

/**
 * UPDATE auf eine mandantengetrennte Tabelle, bereits auf TENANT_ID gefiltert.
 * Die Zielzeilen werden vom Aufrufer über weitere `.eq(...)` eingegrenzt.
 */
export function tenantUpdate(
  table: "links",
  patch: Update<"links">,
): ReturnType<typeof linkUpdate>;
export function tenantUpdate(
  table: "site_settings",
  patch: Update<"site_settings">,
): ReturnType<typeof settingUpdate>;
export function tenantUpdate(
  table: "user_roles",
  patch: Update<"user_roles">,
): ReturnType<typeof roleUpdate>;
export function tenantUpdate(table: TenantTable, patch: Update<TenantTable>) {
  switch (table) {
    case "links":
      return linkUpdate(patch as Update<"links">);
    case "site_settings":
      return settingUpdate(patch as Update<"site_settings">);
    case "user_roles":
      return roleUpdate(patch as Update<"user_roles">);
  }
}

/** DELETE auf eine mandantengetrennte Tabelle, bereits auf TENANT_ID gefiltert. */
export function tenantDelete(table: "links"): ReturnType<typeof linkDelete>;
export function tenantDelete(table: "site_settings"): ReturnType<typeof settingDelete>;
export function tenantDelete(table: "user_roles"): ReturnType<typeof roleDelete>;
export function tenantDelete(table: TenantTable) {
  switch (table) {
    case "links":
      return linkDelete();
    case "site_settings":
      return settingDelete();
    case "user_roles":
      return roleDelete();
  }
}

/** Storage-Pfad im Bucket "uploads": jeder Mandant schreibt in seinen Ordner. */
export function tenantStoragePath(fileName: string): string {
  return `${TENANT_ID}/${fileName}`;
}

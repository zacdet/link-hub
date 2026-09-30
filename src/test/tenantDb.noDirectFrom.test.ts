import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// Stellt sicher, dass der Mandanten-Filter zentral bleibt: außerhalb von
// src/lib/tenantDb.ts darf kein direktes supabase.from("<mandantentabelle>")
// vorkommen. Neuer Zugriff => über die Helfer in src/lib/tenantDb.ts.
const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "..");
const allowedFile = join(srcRoot, "lib", "tenantDb.ts");

const forbidden = /\.from\(\s*"(links|site_settings|user_roles)"\s*\)/;
const walkable = /\.(ts|tsx)$/;

function collectFiles(dir: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "test") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      result.push(...collectFiles(full));
    } else if (walkable.test(entry)) {
      result.push(full);
    }
  }
  return result;
}

describe("tenantDb: kein direkter supabase.from auf mandantengetrennte Tabellen", () => {
  it("findet außerhalb von src/lib/tenantDb.ts keinen solchen Zugriff", () => {
    const offenders = collectFiles(srcRoot)
      .filter((file) => file !== allowedFile)
      .filter((file) => forbidden.test(readFileSync(file, "utf8")))
      .map((file) => relative(srcRoot, file));

    expect(offenders).toEqual([]);
  });
});

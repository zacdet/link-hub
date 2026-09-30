// Mandanten-Kennung dieser Instanz.
//
// Dieselbe Codebasis und dieselbe Datenbank können als viele Instanzen
// laufen. Getrennt werden sie über die Env-Variable VITE_TENANT_ID (siehe
// .env.example). Ein neuer Mandant (Tree) kommt allein über diese Variable
// dazu — hier ist bewusst keine Liste bekannter Tenants hinterlegt.
export function resolveTenantId(raw: string | undefined | null): string {
  return (raw ?? "").trim() || "link-hub";
}

const rawTenant = import.meta.env.VITE_TENANT_ID;

export const TENANT_ID = resolveTenantId(rawTenant);

// Fehlt/leert die Variable, laufen wir als erste Instanz "link-hub". Das ist
// der dokumentierte Default, aber im Browser-Log sichtbar gemacht, damit ein
// versehentlich unkonfigurierter Mandant nicht unbemerkt bleibt.
if (import.meta.env.MODE !== "test" && (rawTenant ?? "").trim() === "") {
  console.warn(
    `[tenant] VITE_TENANT_ID ist nicht gesetzt – verwende Default "${TENANT_ID}". ` +
      "Setze VITE_TENANT_ID in .env, um diese Instanz einem Mandanten zuzuordnen."
  );
}

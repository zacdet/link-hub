/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  /** Mandanten-Kennung dieser Instanz (Default: "link-hub"). */
  readonly VITE_TENANT_ID?: string;
  /** Optionale absolute Site-URL für canonical/og:image (z. B. https://example.org). */
  readonly VITE_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

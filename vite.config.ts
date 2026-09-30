import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Ersetzt den __SITE_URL__-Platzhalter in index.html durch VITE_SITE_URL.
// Ist die Variable nicht gesetzt, bleibt der Platzhalter leer und die
// og:image-Angabe wird relativ ("/favicon.png") — dadurch ist in der
// Codebasis keine Produktions-Domain hart verdrahtet.
function siteUrlPlugin(siteUrl: string): Plugin {
  return {
    name: "link-hub:site-url",
    transformIndexHtml(html) {
      return html.replaceAll("__SITE_URL__", siteUrl.replace(/\/+$/, ""));
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const devPort = Number(env.DEV_PORT) || 8080;

  return {
    server: {
      host: "::",
      port: devPort,
      // erlaubt Cloudflare-Quick-Tunnel (zum Testen auf dem Handy)
      allowedHosts: [".trycloudflare.com"],
      hmr: {
        overlay: false,
      },
    },
    plugins: [react(), siteUrlPlugin(env.VITE_SITE_URL || "")],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
      dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
    },
  };
});

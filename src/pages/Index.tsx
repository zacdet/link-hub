import { useIsAdmin } from "@/hooks/useLinks";
import { useLinksWithCache, useSiteSettingsWithCache } from "@/lib/localCache";
import { LinkCard } from "@/components/LinkCard";
import { ThemedBackground } from "@/components/ThemedBackground";
import { is3DVariant, type ThemeVariant } from "@/lib/themeDefaults";
import { parseFooterLinks } from "@/lib/footerLinks";
import { Link } from "react-router-dom";
import { Settings } from "lucide-react";

// Ursache des unpassenden Lade-Screens (Nutzer-Feedback "am Anfang steht da
// erstmal ein Loading-Screen, der nicht zum Rest passt"): Hier stand ein
// Early-Return, der die ganze Seite - inklusive Header und Design - durch einen
// generischen Lade-Text (font-mono, zentriert) ersetzte, bis BEIDE
// Supabase-Abfragen (useLinks + useSiteSettings) geantwortet hatten. Zusaetzlich
// kam das Theme erst mit site_settings aus der Datenbank, sodass das Design nach
// dem Laden sprang.
//
// Jetzt: Geraest sofort im gewohnten Layout, fehlende Teile als Skeleton in
// Groesse/Rahmen der spaeteren Elemente, und bei Wiederbesuchen fuellen
// useLinksWithCache/useSiteSettingsWithCache (src/lib/localCache.ts) die Seite
// sofort aus dem lokalen Spiegel.
function ProfileSkeleton() {
  return (
    <>
      <div className="relative mb-4">
        <div className="size-20 rounded-full bg-card border border-border animate-pulse" />
      </div>
      {/* Zeilenboxen der echten Elemente (gemessen): h1 = text-2xl -> 2rem,
          Bio = text-sm/leading-relaxed -> 1.42rem pro Zeile (hier zwei Zeilen,
          damit der Kopfbereich genau so hoch ist wie mit dem echten Bio-Text). */}
      <div className="mb-2 h-8 w-40 max-w-full rounded-sm bg-card animate-pulse" />
      <div className="h-[1.42rem] w-[251px] max-w-full rounded-sm bg-card animate-pulse" />
      <div className="h-[1.42rem] w-[180px] max-w-full rounded-sm bg-card animate-pulse" />
    </>
  );
}

// Skeleton im Look einer LinkCard: gleiche Rahmen-, Abstands- und Hoehen-Klassen
// wie StandardLinkCard (link-card + py-3 px-4). Die Balkenhoehen entsprechen den
// gemessenen Zeilenboxen der echten Elemente: Label (font-mono-label) 15px,
// h3 (text-base) 24px, Subtitle (text-xs) 16px - die Karte ist damit exakt
// 89px hoch wie eine geladene Karte ohne Zeilenumbruch.
function LinkCardSkeleton() {
  return (
    <div
      className="link-card py-3 px-4 flex justify-between items-center animate-pulse"
      aria-hidden="true"
    >
      <div className="flex flex-col">
        <div className="mb-1 h-[15px] w-10 rounded-sm bg-muted" />
        <div className="h-6 w-40 max-w-full rounded-sm bg-muted" />
        <div className="mt-1 h-4 w-28 max-w-full rounded-sm bg-muted" />
      </div>
      <div className="h-4 w-4 rounded-sm bg-muted" />
    </div>
  );
}

const Index = () => {
  const { data: links, isLoading: linksLoading } = useLinksWithCache();
  const { data: settings, isLoading: settingsLoading } = useSiteSettingsWithCache();
  const { data: isAdmin } = useIsAdmin();

  // Werte sind alle optional: fehlt ein Key, gilt exakt das bisherige
  // Verhalten (Instanz link-hub bleibt damit optisch unveraendert).
  const profileName = settings?.profile_name || "Your Name";
  const profileBio = settings?.profile_bio || "";
  const profileImage = settings?.profile_image || "https://picsum.photos/200/200";
  const profileLink = settings?.profile_link?.trim() || "";
  const footerLinks = parseFooterLinks(settings?.footer_links);
  const maxWidth = settings?.layout_max_width?.trim() || "";

  const variant = (settings?.theme_variant as ThemeVariant) || "standard";
  const is3D = is3DVariant(variant);

  return (
    <div
      className={`min-h-screen flex flex-col items-center py-12 px-5 relative${
        is3D ? " themed-3d" : ""
      }`}
    >
      {is3D && (
        <ThemedBackground
          variant={variant}
          accent={settings?.theme_accent}
          background={settings?.theme_background}
        />
      )}
      {isAdmin && (
        <Link
          to="/admin"
          className="fixed top-6 right-6 z-50 size-10 flex items-center justify-center bg-card border border-border hover:bg-surface-hover transition-colors"
        >
          <Settings className="size-4 text-muted-foreground" />
        </Link>
      )}

      {/* Profile */}
      <header className="relative z-10 flex flex-col items-center mb-10 text-center">
        {settingsLoading ? (
          <ProfileSkeleton />
        ) : (
          <>
            <div className="relative mb-4">
              <div className="size-20 rounded-full bg-card p-1 border border-border">
                <img
                  src={profileImage}
                  alt={profileName}
                  className="size-full rounded-full object-cover"
                />
              </div>
            </div>
            <h1 className="text-2xl font-light tracking-tight mb-2 text-foreground">
              {profileLink ? (
                <a
                  href={profileLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline underline-offset-4"
                >
                  {profileName}
                </a>
              ) : (
                profileName
              )}
            </h1>
            {profileBio && (
              <p className="text-muted-foreground max-w-[32ch] text-sm leading-relaxed text-pretty italic">
                {profileBio}
              </p>
            )}
          </>
        )}
      </header>

      {/* Links */}
      <main
        className="relative z-10 w-full max-w-md flex flex-col gap-3"
        style={maxWidth ? { maxWidth } : undefined}
      >
        {linksLoading ? (
          <>
            <LinkCardSkeleton />
            <LinkCardSkeleton />
            <LinkCardSkeleton />
            <LinkCardSkeleton />
            <LinkCardSkeleton />
          </>
        ) : links && links.length > 0 ? (
          links.map((link) => <LinkCard key={link.id} link={link} />)
        ) : (
          <div className="text-center text-muted-foreground font-mono-label py-12">
            KEINE LINKS VORHANDEN
          </div>
        )}
      </main>

      <footer className="mt-auto pt-12 pb-2 select-none">
        {footerLinks.length > 0 ? (
          // Optionaler Footer: Farbe ueber Theme-Text (--foreground). Ohne den
          // Key footer_links bleibt der bisherige Footer stehen.
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-foreground">
            {footerLinks.map((link) => (
              <a
                key={`${link.label}-${link.url}`}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline underline-offset-4"
              >
                {link.label}
              </a>
            ))}
          </nav>
        ) : (
          <span className="text-[10px] tracking-widest text-background" aria-hidden="true">
            developed by zacdet
          </span>
        )}
      </footer>
    </div>
  );
};

export default Index;

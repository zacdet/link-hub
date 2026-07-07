import { useLinks, useSiteSettings, useIsAdmin } from "@/hooks/useLinks";
import { LinkCard } from "@/components/LinkCard";
import { ThemedBackground } from "@/components/ThemedBackground";
import { is3DVariant, type ThemeVariant } from "@/lib/themeDefaults";
import { Link } from "react-router-dom";
import { Settings } from "lucide-react";

const Index = () => {
  const { data: links, isLoading: linksLoading } = useLinks();
  const { data: settings, isLoading: settingsLoading } = useSiteSettings();
  const { data: isAdmin } = useIsAdmin();

  if (linksLoading || settingsLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-muted-foreground font-mono-label animate-pulse">
          LOADING...
        </div>
      </div>
    );
  }

  const profileName = settings?.profile_name || "Your Name";
  const profileBio = settings?.profile_bio || "";
  const profileImage = settings?.profile_image || "https://picsum.photos/200/200";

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
          {profileName}
        </h1>
        {profileBio && (
          <p className="text-muted-foreground max-w-[32ch] text-sm leading-relaxed text-pretty italic">
            {profileBio}
          </p>
        )}
      </header>

      {/* Links */}
      <main className="relative z-10 w-full max-w-md flex flex-col gap-3">
        {links && links.length > 0 ? (
          links.map((link) => <LinkCard key={link.id} link={link} />)
        ) : (
          <div className="text-center text-muted-foreground font-mono-label py-12">
            KEINE LINKS VORHANDEN
          </div>
        )}
      </main>

      <footer className="mt-auto pt-12 pb-2 select-none" aria-hidden="true">
        <span className="text-[10px] tracking-widest text-background">
          developed by zacdet
        </span>
      </footer>
    </div>
  );
};

export default Index;

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  useLinks,
  useSiteSettings,
  useIsAdmin,
  useUpsertLink,
  useDeleteLink,
  useUpdateSetting,
  useUpdateLinksOrder,
} from "@/hooks/useLinks";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2, LogOut, GripVertical } from "lucide-react";
import { Link } from "react-router-dom";
import type { Database } from "@/integrations/supabase/types";
import { THEME_VARIANTS, DEFAULT_DESIGN, type ThemeVariant } from "@/lib/themeDefaults";
import { tenantStoragePath, tenantUpdate } from "@/lib/tenantDb";

type LinkType = Database["public"]["Enums"]["link_type"];

interface LinkForm {
  id?: string;
  title: string;
  subtitle: string;
  url: string;
  type: LinkType;
  file_url: string;
  file_size: string;
  duration: string;
  target_date: string | null;
  sort_order: number;
  is_active: boolean;
}

function SortableLinkItem({
  link,
  onEdit,
  onDelete,
}: {
  link: any;
  onEdit: (link: any) => void;
  onDelete: (id: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: link.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : "auto",
    position: "relative" as const,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="bg-card border border-border p-4 flex items-center justify-between group"
    >
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-1 -ml-1 hover:bg-muted rounded transition-colors"
        >
          <GripVertical className="size-4 text-muted-foreground shrink-0" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono-label text-muted-foreground text-[10px]">
              {link.type.toUpperCase()}
            </span>
            {!link.is_active && (
              <span className="font-mono-label text-destructive text-[10px]">
                INAKTIV
              </span>
            )}
          </div>
          <p className="text-sm text-foreground truncate font-medium">{link.title}</p>
        </div>
      </div>
      <div className="flex gap-2 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2"
          onClick={() => onEdit(link)}
        >
          Edit
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2"
          onClick={() => onDelete(link.id)}
        >
          <Trash2 className="size-4 text-destructive" />
        </Button>
      </div>
    </div>
  );
}

const emptyForm: LinkForm = {
  title: "",
  subtitle: "",
  url: "",
  type: "link",
  file_url: "",
  file_size: "",
  duration: "",
  target_date: null,
  sort_order: 0,
  is_active: true,
};

export default function Admin() {
  const navigate = useNavigate();
  const { data: isAdmin, isLoading: adminLoading } = useIsAdmin();
  const { data: links } = useLinks();
  const { data: settings } = useSiteSettings();
  const upsertLink = useUpsertLink();
  const deleteLink = useDeleteLink();
  const updateSetting = useUpdateSetting();
  const updateLinksOrder = useUpdateLinksOrder();

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const [editingLink, setEditingLink] = useState<LinkForm | null>(null);
  const [profileName, setProfileName] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileImage, setProfileImage] = useState("");
  const [favicon, setFavicon] = useState("");
  const [siteTitle, setSiteTitle] = useState("");
  const [activeTab, setActiveTab] = useState<"links" | "profile" | "design">("links");

  // Design state
  const [themeText, setThemeText] = useState("#f2f2f2");
  const [themeCardBg, setThemeCardBg] = useState("#1a1a1c");
  const [themeCardText, setThemeCardText] = useState("#f2f2f2");
  const [themeAccent, setThemeAccent] = useState("#f2f2f2");
  const [themeBackground, setThemeBackground] = useState("#0d0d0e");
  const [themeRadius, setThemeRadius] = useState("0.25rem");
  const [themeFont, setThemeFont] = useState("Hanken Grotesk");
  const [themeVariant, setThemeVariant] = useState<ThemeVariant>("standard");

  useEffect(() => {
    if (settings) {
      setProfileName(settings.profile_name || "");
      setProfileBio(settings.profile_bio || "");
      setProfileImage(settings.profile_image || "");
      setFavicon(settings.favicon || "");
      setSiteTitle(settings.site_title || "");
      setThemeText(settings.theme_text || "#f2f2f2");
      setThemeCardBg(settings.theme_card_bg || "#1a1a1c");
      setThemeCardText(settings.theme_card_text || "#f2f2f2");
      setThemeAccent(settings.theme_accent || "#f2f2f2");
      setThemeBackground(settings.theme_background || "#0d0d0e");
      setThemeRadius(settings.theme_radius || "0.25rem");
      setThemeFont(settings.theme_font || "Hanken Grotesk");
      setThemeVariant((settings.theme_variant as ThemeVariant) || "standard");
    }
  }, [settings]);

  useEffect(() => {
    if (!adminLoading && !isAdmin) {
      // Check if user is logged in
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (!user) navigate("/auth");
        else {
          toast.error("Kein Admin-Zugang für diese Instanz");
          navigate("/");
        }
      });
    }
  }, [isAdmin, adminLoading, navigate]);

  if (adminLoading || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-muted-foreground font-mono-label animate-pulse">
          LOADING...
        </div>
      </div>
    );
  }

  const handleSaveLink = async () => {
    if (!editingLink) return;
    try {
      await upsertLink.mutateAsync({
        id: editingLink.id,
        title: editingLink.title,
        subtitle: editingLink.subtitle || null,
        url: editingLink.url || null,
        type: editingLink.type,
        file_url: editingLink.file_url || null,
        file_size: editingLink.file_size || null,
        duration: editingLink.duration || null,
        target_date: editingLink.target_date || null,
        sort_order: editingLink.sort_order,
        is_active: editingLink.is_active,
      });
      toast.success("Link gespeichert");
      setEditingLink(null);
    } catch (error: any) {
      console.error("Error saving link:", error);
      toast.error(`Fehler beim Speichern: ${error.message || "Unbekannter Fehler"}`);
    }
  };

  const handleDeleteLink = async (id: string) => {
    try {
      await deleteLink.mutateAsync(id);
      toast.success("Link gelöscht");
    } catch {
      toast.error("Fehler beim Löschen");
    }
  };

  const handleSaveSettings = async () => {
    try {
      await Promise.all([
        updateSetting.mutateAsync({ key: "profile_name", value: profileName }),
        updateSetting.mutateAsync({ key: "profile_bio", value: profileBio }),
        updateSetting.mutateAsync({ key: "profile_image", value: profileImage }),
        updateSetting.mutateAsync({ key: "favicon", value: favicon }),
        updateSetting.mutateAsync({ key: "site_title", value: siteTitle }),
      ]);
      toast.success("Einstellungen gespeichert");
    } catch {
      toast.error("Fehler beim Speichern");
    }
  };

  const handleSaveDesign = async () => {
    try {
      await Promise.all([
        updateSetting.mutateAsync({ key: "theme_text", value: themeText }),
        updateSetting.mutateAsync({ key: "theme_card_bg", value: themeCardBg }),
        updateSetting.mutateAsync({ key: "theme_card_text", value: themeCardText }),
        updateSetting.mutateAsync({ key: "theme_accent", value: themeAccent }),
        updateSetting.mutateAsync({ key: "theme_background", value: themeBackground }),
        updateSetting.mutateAsync({ key: "theme_radius", value: themeRadius }),
        updateSetting.mutateAsync({ key: "theme_font", value: themeFont }),
        updateSetting.mutateAsync({ key: "theme_variant", value: themeVariant }),
      ]);
      toast.success("Design gespeichert");
    } catch {
      toast.error("Fehler beim Speichern");
    }
  };

  const handleResetDesign = () => {
    setThemeText(DEFAULT_DESIGN.theme_text);
    setThemeCardBg(DEFAULT_DESIGN.theme_card_bg);
    setThemeCardText(DEFAULT_DESIGN.theme_card_text);
    setThemeAccent(DEFAULT_DESIGN.theme_accent);
    setThemeBackground(DEFAULT_DESIGN.theme_background);
    setThemeRadius(DEFAULT_DESIGN.theme_radius);
    setThemeFont(DEFAULT_DESIGN.theme_font);
    toast.success('Auf Standardfarben zurückgesetzt – zum Übernehmen "Design speichern" klicken');
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !links) return;

    const oldIndex = links.findIndex((l) => l.id === active.id);
    const newIndex = links.findIndex((l) => l.id === over.id);

    const newLinks = arrayMove(links, oldIndex, newIndex);
    
    const updates = newLinks.map((link, index) => ({
      ...link,
      sort_order: index,
    }));

    try {
      await updateLinksOrder.mutateAsync(updates);
      toast.success("Reihenfolge aktualisiert");
    } catch (error: any) {
      console.error("Error moving link:", error);
      toast.error(`Fehler beim Verschieben: ${error.message || "Unbekannter Fehler"}`);
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: "file_url" | "profile_image_upload" | "favicon_upload"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop();
    const path = tenantStoragePath(`${Date.now()}.${ext}`);
    const { error } = await supabase.storage.from("uploads").upload(path, file, {
      contentType: file.type || "application/octet-stream",
    });
    if (error) {
      toast.error(`Upload fehlgeschlagen: ${error.message}`);
      return;
    }

    const { data: urlData } = supabase.storage.from("uploads").getPublicUrl(path);
    const publicUrl = urlData.publicUrl;
    const fileSize = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

    if (field === "file_url" && editingLink) {
      setEditingLink((prev) =>
        prev ? { ...prev, file_url: publicUrl, file_size: fileSize } : prev
      );
      // If the link already exists in the DB, persist file_url immediately
      if (editingLink.id) {
        const { error: updateError } = await tenantUpdate("links", {
          file_url: publicUrl,
          file_size: fileSize,
        })
          .eq("id", editingLink.id);
        if (updateError) {
          toast.error(`Speichern fehlgeschlagen: ${updateError.message}`);
          return;
        }
        toast.success("Datei hochgeladen & gespeichert");
      } else {
        toast.success("Datei hochgeladen – jetzt noch Speichern klicken!");
      }
    } else if (field === "profile_image_upload") {
      setProfileImage(publicUrl);
      toast.success("Bild hochgeladen");
    } else if (field === "favicon_upload") {
      setFavicon(publicUrl);
      toast.success("Favicon hochgeladen");
    }
  };

  return (
    <div className="min-h-screen py-12 px-6">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-12">
          <Link
            to="/"
            className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-4" />
            <span className="font-mono-label">ZURÜCK</span>
          </Link>
          <h1 className="font-mono-label text-muted-foreground">ADMIN PANEL</h1>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
          >
            <LogOut className="size-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-4 mb-8 border-b border-border pb-4">
          {(["links", "profile", "design"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`font-mono-label transition-colors ${
                activeTab === tab
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab === "links" ? "LINKS" : tab === "profile" ? "PROFIL" : "DESIGN"}
            </button>
          ))}
        </div>

        {activeTab === "links" && (
          <div className="space-y-6">
            {/* Link Editor */}
            {editingLink ? (
              <div className="bg-card border border-border p-6 space-y-4">
                <h2 className="font-mono-label text-muted-foreground mb-4">
                  {editingLink.id ? "LINK BEARBEITEN" : "NEUER LINK"}
                </h2>
                <Input
                  placeholder="Titel"
                  value={editingLink.title}
                  onChange={(e) =>
                    setEditingLink({ ...editingLink, title: e.target.value })
                  }
                  className="bg-background border-border"
                />
                <Input
                  placeholder="Untertitel"
                  value={editingLink.subtitle}
                  onChange={(e) =>
                    setEditingLink({ ...editingLink, subtitle: e.target.value })
                  }
                  className="bg-background border-border"
                />
                <Select
                  value={editingLink.type}
                  onValueChange={(v) =>
                    setEditingLink({ ...editingLink, type: v as LinkType })
                  }
                >
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="link">Link</SelectItem>
                    <SelectItem value="music">Musik</SelectItem>
                    <SelectItem value="document">Dokument</SelectItem>
                    <SelectItem value="timer">Timer</SelectItem>
                  </SelectContent>
                </Select>
                {editingLink.type === "timer" && (
                  <div className="space-y-2">
                    <label className="font-mono-label text-muted-foreground">
                      ZIEL-DATUM & UHRZEIT
                    </label>
                    <Input
                      type="datetime-local"
                      value={editingLink.target_date || ""}
                      onChange={(e) =>
                        setEditingLink({ ...editingLink, target_date: e.target.value })
                      }
                      className="bg-background border-border text-foreground scheme-dark"
                    />
                  </div>
                )}
                <Input
                  placeholder="URL"
                  value={editingLink.url}
                  onChange={(e) =>
                    setEditingLink({ ...editingLink, url: e.target.value })
                  }
                  className="bg-background border-border"
                />
                {(editingLink.type === "music" || editingLink.type === "document") && (
                  <div className="space-y-2">
                    <label className="font-mono-label text-muted-foreground">
                      DATEI HOCHLADEN
                    </label>
                    <Input
                      type="file"
                      accept={editingLink.type === "music" ? "audio/*" : ".pdf,.doc,.docx"}
                      onChange={(e) => handleFileUpload(e, "file_url")}
                      className="bg-background border-border"
                    />
                    {editingLink.file_url && (
                      <a
                        href={editingLink.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-muted-foreground hover:text-foreground underline truncate block"
                      >
                        {editingLink.file_url}
                      </a>
                    )}
                  </div>
                )}
                {editingLink.type === "music" && (
                  <Input
                    placeholder="Dauer (z.B. 03:42)"
                    value={editingLink.duration}
                    onChange={(e) =>
                      setEditingLink({ ...editingLink, duration: e.target.value })
                    }
                    className="bg-background border-border"
                  />
                )}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono-label text-muted-foreground">POSITION (DRAG & DROP NUTZEN)</label>
                  <Input
                    placeholder="Position"
                    type="number"
                    value={editingLink.sort_order}
                    disabled
                    className="bg-muted/50 border-border cursor-not-allowed opacity-50"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <Switch
                    checked={editingLink.is_active}
                    onCheckedChange={(c) =>
                      setEditingLink({ ...editingLink, is_active: c })
                    }
                  />
                  <span className="font-mono-label text-muted-foreground">AKTIV</span>
                </div>
                <div className="flex gap-3 pt-4">
                  <Button onClick={handleSaveLink} className="flex-1">
                    Speichern
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setEditingLink(null)}
                    className="flex-1"
                  >
                    Abbrechen
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                onClick={() => setEditingLink({ ...emptyForm })}
                className="w-full"
                variant="outline"
              >
                <Plus className="size-4 mr-2" />
                Neuer Link
              </Button>
            )}

            {/* Link List */}
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={links?.map((l) => l.id) || []}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {links?.map((link) => (
                    <SortableLinkItem
                      key={link.id}
                      link={link}
                      onEdit={(l) =>
                        setEditingLink({
                          id: l.id,
                          title: l.title,
                          subtitle: l.subtitle || "",
                          url: l.url || "",
                          type: l.type,
                          file_url: l.file_url || "",
                          file_size: l.file_size || "",
                          duration: l.duration || "",
                          target_date: l.target_date || null,
                          sort_order: l.sort_order,
                          is_active: l.is_active,
                        })
                      }
                      onDelete={handleDeleteLink}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </div>
        )}

        {activeTab === "profile" && (
          <div className="space-y-6">
            <div className="bg-card border border-border p-6 space-y-4">
              <h2 className="font-mono-label text-muted-foreground mb-4">
                PROFIL EINSTELLUNGEN
              </h2>
              <Input
                placeholder="Name"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="bg-background border-border"
              />
              <Textarea
                placeholder="Bio"
                value={profileBio}
                onChange={(e) => setProfileBio(e.target.value)}
                className="bg-background border-border"
              />
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  PROFILBILD
                </label>
                <Input
                  placeholder="Bild-URL"
                  value={profileImage}
                  onChange={(e) => setProfileImage(e.target.value)}
                  className="bg-background border-border"
                />
                <span className="font-mono-label text-muted-foreground block">ODER</span>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFileUpload(e, "profile_image_upload")}
                  className="bg-background border-border"
                />
                {profileImage && (
                  <img
                    src={profileImage}
                    alt="Preview"
                    className="size-20 rounded-full object-cover"
                  />
                )}
              </div>
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  TAB-TITEL
                </label>
                <Input
                  placeholder="z.B. BreFaK Links - 82. BuFaK Bremen 2026"
                  value={siteTitle}
                  onChange={(e) => setSiteTitle(e.target.value)}
                  className="bg-background border-border"
                />
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Titel im Browser-Tab. Leer lassen für den Standardtitel der Seite.
                </p>
              </div>
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  FAVICON
                </label>
                <Input
                  placeholder="Favicon-URL (.ico, .png, .svg)"
                  value={favicon}
                  onChange={(e) => setFavicon(e.target.value)}
                  className="bg-background border-border"
                />
                <span className="font-mono-label text-muted-foreground block">ODER</span>
                <Input
                  type="file"
                  accept="image/png,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,.ico"
                  onChange={(e) => handleFileUpload(e, "favicon_upload")}
                  className="bg-background border-border"
                />
                {favicon && (
                  <img
                    src={favicon}
                    alt="Favicon-Vorschau"
                    className="size-8 object-contain border border-border bg-background p-1"
                  />
                )}
              </div>
              <Button onClick={handleSaveSettings} className="w-full">
                Speichern
              </Button>
            </div>
          </div>
        )}

        {activeTab === "design" && (
          <div className="space-y-6">
            <div className="bg-card border border-border p-6 space-y-4">
              <h2 className="font-mono-label text-muted-foreground mb-4">
                DESIGN ANPASSUNGEN
              </h2>

              {/* Theme-Variante */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  THEME
                </label>
                <Select
                  value={themeVariant}
                  onValueChange={(v) => setThemeVariant(v as ThemeVariant)}
                >
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {THEME_VARIANTS.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Standard = klassischer Look. Fluid / Particles / Minimal nutzen
                  animierte 3D-Hintergründe – Hintergrund- und Akzentfarbe steuern
                  deren Optik mit.
                </p>
              </div>

              {/* Accent Color */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  HOVER / AKZENTFARBE
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={themeAccent}
                    onChange={(e) => setThemeAccent(e.target.value)}
                    className="size-10 rounded cursor-pointer border border-border bg-transparent"
                  />
                  <Input
                    value={themeAccent}
                    onChange={(e) => setThemeAccent(e.target.value)}
                    className="bg-background border-border flex-1"
                    placeholder="#f2f2f2"
                  />
                </div>
              </div>

              {/* Background Color */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  HINTERGRUNDFARBE
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={themeBackground}
                    onChange={(e) => setThemeBackground(e.target.value)}
                    className="size-10 rounded cursor-pointer border border-border bg-transparent"
                  />
                  <Input
                    value={themeBackground}
                    onChange={(e) => setThemeBackground(e.target.value)}
                    className="bg-background border-border flex-1"
                    placeholder="#0d0d0e"
                  />
                </div>
              </div>

              {/* Text Color */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  TEXTFARBE GLOBAL
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={themeText}
                    onChange={(e) => setThemeText(e.target.value)}
                    className="size-10 rounded cursor-pointer border border-border bg-transparent"
                  />
                  <Input
                    value={themeText}
                    onChange={(e) => setThemeText(e.target.value)}
                    className="bg-background border-border flex-1"
                    placeholder="#f2f2f2"
                  />
                </div>
              </div>

              {/* Card Background */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  KARTEN-HINTERGRUND
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={themeCardBg}
                    onChange={(e) => setThemeCardBg(e.target.value)}
                    className="size-10 rounded cursor-pointer border border-border bg-transparent"
                  />
                  <Input
                    value={themeCardBg}
                    onChange={(e) => setThemeCardBg(e.target.value)}
                    className="bg-background border-border flex-1"
                    placeholder="#1a1a1c"
                  />
                </div>
              </div>

              {/* Card Text Color */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  KARTEN-TEXTFARBE
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={themeCardText}
                    onChange={(e) => setThemeCardText(e.target.value)}
                    className="size-10 rounded cursor-pointer border border-border bg-transparent"
                  />
                  <Input
                    value={themeCardText}
                    onChange={(e) => setThemeCardText(e.target.value)}
                    className="bg-background border-border flex-1"
                    placeholder="#f2f2f2"
                  />
                </div>
              </div>

              {/* Border Radius */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  ECKEN-RUNDUNG
                </label>
                <Select value={themeRadius} onValueChange={setThemeRadius}>
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0rem">Eckig (0)</SelectItem>
                    <SelectItem value="0.25rem">Leicht (0.25rem)</SelectItem>
                    <SelectItem value="0.5rem">Mittel (0.5rem)</SelectItem>
                    <SelectItem value="0.75rem">Rund (0.75rem)</SelectItem>
                    <SelectItem value="1rem">Sehr rund (1rem)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Font */}
              <div className="space-y-2">
                <label className="font-mono-label text-muted-foreground">
                  SCHRIFTART
                </label>
                <Select value={themeFont} onValueChange={setThemeFont}>
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Hanken Grotesk">Hanken Grotesk</SelectItem>
                    <SelectItem value="Inter">Inter</SelectItem>
                    <SelectItem value="Space Grotesk">Space Grotesk</SelectItem>
                    <SelectItem value="DM Sans">DM Sans</SelectItem>
                    <SelectItem value="Outfit">Outfit</SelectItem>
                    <SelectItem value="Sora">Sora</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Preview */}
              <div
                className="mt-6 p-6 border border-border"
                style={{
                  backgroundColor: themeBackground,
                  borderRadius: themeRadius,
                }}
              >
                <p className="text-xs text-center mb-3" style={{ color: themeText, fontFamily: themeFont }}>
                  VORSCHAU
                </p>
                <div
                  className="p-3 border border-border"
                  style={{ backgroundColor: themeCardBg, borderRadius: themeRadius }}
                >
                  <p className="text-sm" style={{ color: themeCardText, fontFamily: themeFont }}>
                    Beispiel Link-Karte
                  </p>
                </div>
              </div>

              <Button onClick={handleSaveDesign} className="w-full">
                Design speichern
              </Button>
              <Button
                variant="outline"
                onClick={handleResetDesign}
                className="w-full"
              >
                Wiederherstellen
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Statische Demo-Daten fuer den /v2-Showcase (keine DB-Anbindung).

export interface DemoLink {
  id: string;
  type: "link" | "document" | "music" | "timer";
  title: string;
  subtitle?: string;
  meta?: string; // z.B. Dateigroesse oder Dauer
  url: string;
}

export const demoProfile = {
  name: "BreFaK ’26",
  bio: "Alle Links, Dokumente & der Sound zur 82. BuFaK in Bremen — an einem Ort.",
  // Dezentes, neutrales Demo-Avatar (Unsplash, abstrakt)
  image:
    "https://images.unsplash.com/photo-1635776062127-d379bfcba9f8?q=80&w=400&auto=format&fit=crop",
};

export const demoLinks: DemoLink[] = [
  {
    id: "1",
    type: "link",
    title: "Programm & Zeitplan",
    subtitle: "Alle Sessions im Überblick",
    url: "#",
  },
  {
    id: "2",
    type: "document",
    title: "Anreise & Lageplan",
    subtitle: "PDF",
    meta: "2.4 MB",
    url: "#",
  },
  {
    id: "3",
    type: "music",
    title: "Official Playlist",
    subtitle: "Der Sound der Tagung",
    meta: "3:48",
    url: "#",
  },
  {
    id: "4",
    type: "timer",
    title: "Countdown bis zur Eröffnung",
    subtitle: "Es wird ernst",
    url: "#",
  },
  {
    id: "5",
    type: "link",
    title: "Instagram",
    subtitle: "@brefak26",
    url: "#",
  },
];

export const TYPE_LABEL: Record<DemoLink["type"], string> = {
  link: "LINK",
  document: "DOKUMENT",
  music: "MUSIK",
  timer: "COUNTDOWN",
};

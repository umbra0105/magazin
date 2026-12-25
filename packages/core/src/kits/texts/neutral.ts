import type { KitTexts } from "../types";

/**
 * Textele neutre: locuri clare de completat, fără nimic dintr-un domeniu anume. `{magazin}` se înlocuiește cu numele din
 * setări. Fără prețuri, cifre, ani de experiență, garanții sau recenzii.
 */
const OFFER = "/#oferta";

const SERVICE_TEXT = "Completează: ce cuprinde serviciul, în una sau două fraze.";

const service = (icon: string, title: string, href: string) => ({
  icon,
  iconImage: null,
  title,
  text: SERVICE_TEXT,
  image: null,
  href,
});

const step = (drawing: string, title: string, text: string) => ({
  drawing,
  drawingImage: null,
  title,
  text,
});

const page = (slug: string, title: string) => ({
  slug,
  title,
  description: "Completează: ce cuprinde serviciul și cui îi este de folos.",
  paragraphs: [
    "Completează: ce faci în acest serviciu și ce primește clientul.",
    "Completează: cum se desfășoară și de ce are nevoie clientul să pregătească.",
  ],
});

export const NEUTRAL_TEXTS: KitTexts = {
  id: "neutral",
  name: "Neutre",
  description: "Locuri de completat cu ce faci tu, pentru orice domeniu.",
  home: {
    seoTitle: "{magazin}",
    seoDescription: "Serviciile și produsele {magazin}.",
    sections: {
      slideshowHero: {
        title: "Scrie aici ce faci, într-o propoziție",
        text: "Completează: ce oferi, pentru cine și în ce zonă.",
        buttonLabel: "Cere o ofertă",
        buttonHref: OFFER,
        secondLabel: "Vezi serviciile",
        secondHref: "/#servicii",
        slides: [],
      },
      serviceRing: {
        title: "Serviciile noastre",
        text: "",
        linkLabel: "Află mai multe",
        services: [
          service("design", "Serviciul 1", "/serviciu-1"),
          service("build", "Serviciul 2", "/serviciu-2"),
          service("maintenance", "Serviciul 3", "/serviciu-3"),
          service("equipment", "Produse", "/magazin"),
        ],
      },
      beforeAfter: {
        title: "Înainte și după",
        text: "Completează: ce se schimbă după lucrarea ta.",
        beforeImage: null,
        afterImage: null,
        beforeLabel: "Înainte",
        afterLabel: "După",
        buttonLabel: "Cere o ofertă",
        buttonHref: OFFER,
        moreLabel: "",
        moreHref: "",
      },
      gallery: { title: "Lucrările noastre", items: [] },
      featureBand: {
        title: "Ce mai oferim",
        text: "Completează: un serviciu sau un produs pe care vrei să-l scoți în față.",
        image: null,
        buttonLabel: "Cere o ofertă",
        buttonHref: OFFER,
        moreLabel: "",
        moreHref: "",
      },
      processSteps: {
        title: "Cum lucrăm",
        steps: [
          step("visit", "Discuție", "Vorbim și stabilim ce îți dorești."),
          step("offer", "Ofertă", "Primești soluția și prețul, în scris."),
          step("build", "Execuție", "Facem lucrarea etapă cu etapă."),
          step("handover", "Predare", "Verificăm împreună și îți explicăm ce urmează."),
        ],
      },
      products: {
        title: "Produsele noastre",
        text: "",
        source: "recommended",
        collectionId: null,
        count: 4,
        linkLabel: "Vezi toate produsele",
        linkHref: "/magazin",
      },
      quoteForm: {
        title: "Cere o ofertă",
        text: "",
        buttonLabel: "Trimite cererea",
        thanks: "Am primit cererea. Te contactăm în curând.",
      },
    },
  },
  pages: [
    page("serviciu-1", "Serviciul 1"),
    page("serviciu-2", "Serviciul 2"),
    page("serviciu-3", "Serviciul 3"),
  ],
  shopTitle: "",
  menu: [
    { label: "Acasă", url: "/" },
    { label: "Servicii", url: "/#servicii" },
    { label: "Lucrări", url: "/#lucrari" },
    { label: "Magazin", url: "/magazin" },
    { label: "Cere o ofertă", url: OFFER },
  ],
};

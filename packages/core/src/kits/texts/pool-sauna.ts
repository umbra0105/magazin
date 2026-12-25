import type { KitTexts } from "../types";

/**
 * Textele «Piscine și saune». `{magazin}` se înlocuiește cu numele din setări. Fără prețuri, cifre, ani de experiență,
 * garanții sau recenzii: ce ține de firmă îl scrie proprietarul din admin.
 */
const OFFER = "/#oferta";

const service = (icon: string, title: string, text: string, href: string) => ({
  icon,
  iconImage: null,
  title,
  text,
  image: null,
  href,
});

const step = (drawing: string, title: string, text: string) => ({
  drawing,
  drawingImage: null,
  title,
  text,
});

export const POOL_SAUNA_TEXTS: KitTexts = {
  id: "pool-sauna",
  name: "Piscine și saune",
  description: "Pentru o firmă care construiește și întreține piscine și saune.",
  home: {
    seoTitle: "Piscine, saune și întreținere | {magazin}",
    seoDescription:
      "Proiectare, construcție, echipamente și întreținere de piscine, și saune din lemn.",
    sections: {
      slideshowHero: {
        title: "Construim piscine și tot ce le înconjoară",
        text: "Proiectare, construcție, echipamente și întreținere, cu o singură echipă. Construim și saune.",
        buttonLabel: "Cere o ofertă",
        buttonHref: OFFER,
        secondLabel: "Vezi serviciile",
        secondHref: "/#servicii",
        slides: [],
      },
      serviceRing: {
        title: "Servicii pentru piscine",
        text: "",
        linkLabel: "Află mai multe",
        services: [
          service(
            "design",
            "Proiect",
            "Măsurăm, stabilim forma și bugetul și desenăm piscina cu tot ce o înconjoară.",
            "/proiectare",
          ),
          service(
            "build",
            "Construcție",
            "Săpătură, armătură, beton și hidroizolație, etapă cu etapă.",
            "/constructie",
          ),
          service(
            "finish",
            "Finisaje",
            "Liner sau mozaic și trepte, în culorile pe care le alegi.",
            "/finisaje",
          ),
          service(
            "equipment",
            "Echipamente",
            "Pompe, filtre, încălzire și tratarea apei, alese pentru piscina ta.",
            "/magazin",
          ),
          service("light", "Iluminat", "Lumini în apă și în jur, pentru seară.", "/iluminat"),
          service(
            "deck",
            "Borduri și plajă",
            "Borduri, pavaj și zona de șezlonguri din jurul apei.",
            "/borduri-si-plaja",
          ),
          service(
            "accessory",
            "Accesorii",
            "Scări, colaci, plase de curățat și tot ce mai trebuie lângă piscină.",
            "/magazin",
          ),
        ],
      },
      beforeAfter: {
        title: "Întreținerea piscinelor",
        text: "Curățare, tratarea apei și pregătirea piscinei la început și la final de sezon.",
        beforeImage: null,
        afterImage: null,
        beforeLabel: "Înainte",
        afterLabel: "După",
        buttonLabel: "Cere ofertă de întreținere",
        buttonHref: OFFER,
        moreLabel: "Despre întreținere",
        moreHref: "/intretinere",
        anchor: "intretinere",
      },
      gallery: { title: "Lucrări: piscine și saune", items: [] },
      featureBand: {
        title: "Saune din lemn",
        text: "Construim saune noi și le recondiționăm pe cele existente: lemn, izolație și încălzitor.",
        image: null,
        buttonLabel: "Ofertă pentru saună",
        buttonHref: OFFER,
        moreLabel: "Despre saune",
        moreHref: "/saune",
        anchor: "saune",
      },
      processSteps: {
        title: "Cum lucrăm",
        steps: [
          step("visit", "Vizită", "Venim la tine, măsurăm și discutăm ce îți dorești."),
          step("offer", "Ofertă", "Primești soluția și prețul, în scris."),
          step("build", "Execuție", "Lucrăm etapă cu etapă și îți trimitem fotografii pe parcurs."),
          step("handover", "Predare", "Punem totul în funcțiune și îți arătăm cum se întreține."),
        ],
      },
      products: {
        title: "Echipamente și accesorii pentru piscine",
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
    {
      slug: "proiectare",
      title: "Proiectare piscine",
      description: "Proiectăm piscina împreună cu spațiul din jurul ei.",
      paragraphs: [
        "Venim la tine, măsurăm terenul și discutăm forma, adâncimea și felul în care vrei să folosești piscina.",
        "Primești desenul piscinei cu tot ce o înconjoară, împreună cu bugetul discutat.",
      ],
    },
    {
      slug: "constructie",
      title: "Construcție piscine",
      description: "Construim piscina etapă cu etapă, de la săpătură la punerea în funcțiune.",
      paragraphs: [
        "Săpătură, armătură, turnarea betonului și hidroizolație, în ordinea corectă.",
        "Pe parcurs îți arătăm ce s-a făcut și ce urmează.",
      ],
    },
    {
      slug: "finisaje",
      title: "Finisaje pentru piscine",
      description: "Liner sau mozaic, trepte și detalii, în culorile pe care le alegi.",
      paragraphs: ["Alegem împreună finisajul: liner sau mozaic, trepte și detaliile marginii."],
    },
    {
      slug: "iluminat",
      title: "Iluminat pentru piscine",
      description: "Lumini în apă și în jurul ei, pentru serile de lângă piscină.",
      paragraphs: ["Montăm lumini în piscină și în zona din jur, cu comandă simplă."],
    },
    {
      slug: "borduri-si-plaja",
      title: "Borduri și zona de plajă",
      description: "Borduri, pavaj și zona de șezlonguri din jurul piscinei.",
      paragraphs: ["Amenajăm marginea piscinei și zona de stat: borduri, pavaj și șezlonguri."],
    },
    {
      slug: "intretinere",
      title: "Întreținerea piscinelor",
      description:
        "Curățare, tratarea apei și pregătirea piscinei la început și la final de sezon.",
      paragraphs: [
        "Curățăm piscina, verificăm și tratăm apa și ne uităm la pompă și la filtru.",
        "La început de sezon o punem în funcțiune, iar la final o pregătim pentru iarnă.",
      ],
    },
    {
      slug: "saune",
      title: "Saune din lemn",
      description: "Construim saune noi și le recondiționăm pe cele existente.",
      paragraphs: [
        "Alegem împreună lemnul, mărimea și încălzitorul, apoi construim sauna cu izolația potrivită.",
        "Dacă ai deja o saună, o putem recondiționa.",
      ],
    },
  ],
  shopTitle: "Echipamente și accesorii pentru piscine și saune",
  menu: [
    { label: "Acasă", url: "/" },
    { label: "Piscine", url: "/#servicii" },
    { label: "Întreținere", url: "/#intretinere" },
    { label: "Lucrări", url: "/#lucrari" },
    { label: "Saune", url: "/#saune" },
    { label: "Magazin", url: "/magazin" },
    { label: "Cere o ofertă", url: OFFER },
  ],
};

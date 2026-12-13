import { describe, expect, it } from "vitest";
import {
  breadcrumbList,
  itemList,
  jsonLdText,
  localBusinessLd,
  organizationLd,
  priceDecimal,
  productLd,
  schemaAvailability,
  websiteLd,
} from "./structured-data";

const BASE = "https://magazin.test";
const av = (state: "in_stock" | "limited" | "on_order" | "unavailable") => ({
  state,
  purchasable: state !== "unavailable",
  leadTimeDays: null,
  remainingSteps: null,
});

describe("priceDecimal", () => {
  it("bani întregi → zecimal exact, fără float", () => {
    expect(priceDecimal(19900)).toBe("199.00");
    expect(priceDecimal(5)).toBe("0.05");
    expect(priceDecimal(1999)).toBe("19.99");
    expect(priceDecimal(0)).toBe("0.00");
    expect(priceDecimal(123456789)).toBe("1234567.89");
  });
});

describe("jsonLdText", () => {
  it("nicio valoare nu poate închide eticheta script", () => {
    const text = jsonLdText({ name: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("</script>");
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual({ name: "</script><script>alert(1)</script>" });
  });
});

describe("schemaAvailability", () => {
  it("stările vizibile → vocabularul schema.org", () => {
    expect(schemaAvailability(av("in_stock"))).toBe("https://schema.org/InStock");
    expect(schemaAvailability(av("limited"))).toBe("https://schema.org/LimitedAvailability");
    expect(schemaAvailability(av("on_order"))).toBe("https://schema.org/BackOrder");
    expect(schemaAvailability(av("unavailable"))).toBe("https://schema.org/OutOfStock");
  });
});

describe("liste", () => {
  it("BreadcrumbList cu poziții de la 1 și adrese absolute", () => {
    const ld = breadcrumbList(`${BASE}/`, [
      { name: "Acasă", href: "/" },
      { name: "Pompe", href: "/categorie/pompe" },
    ]) as { itemListElement: { position: number; item: string }[] };
    expect(ld.itemListElement.map((e) => [e.position, e.item])).toEqual([
      [1, "https://magazin.test/"],
      [2, "https://magazin.test/categorie/pompe"],
    ]);
  });

  it("ItemList respectă decalajul paginii", () => {
    const ld = itemList(BASE, [{ name: "A", href: "/produs/a" }], 24) as {
      itemListElement: { position: number; url: string }[];
    };
    expect(ld.itemListElement[0]).toMatchObject({
      position: 25,
      url: "https://magazin.test/produs/a",
    });
  });
});

describe("productLd", () => {
  const base = {
    base: BASE,
    href: "/produs/pompa",
    name: "Pompă",
    description: "Descriere",
    images: ["https://cdn.test/a.webp"],
    brand: "AstralPool",
    currency: "RON",
  };

  it("o variantă: o ofertă cu prețul afișat, moneda, disponibilitatea și adresa canonică", () => {
    const ld = productLd({
      ...base,
      variants: [{ sku: "S1", ean: "5901234123457", amount: 19900, availability: av("in_stock") }],
    });
    expect(ld).toMatchObject({
      "@type": "Product",
      name: "Pompă",
      sku: "S1",
      gtin: "5901234123457",
      brand: { name: "AstralPool" },
      offers: {
        "@type": "Offer",
        price: "199.00",
        priceCurrency: "RON",
        availability: "https://schema.org/InStock",
        url: "https://magazin.test/produs/pompa",
      },
    });
  });

  it("mai multe variante: câte o ofertă fiecare; fără imagini, brand sau descriere nu apar câmpuri goale", () => {
    const ld = productLd({
      ...base,
      images: [],
      brand: null,
      description: undefined,
      variants: [
        { sku: "A", ean: null, amount: 1000, availability: av("in_stock") },
        { sku: "B", ean: null, amount: 2000, availability: av("unavailable") },
      ],
    }) as { offers: unknown[] } & Record<string, unknown>;
    expect(ld.offers).toHaveLength(2);
    expect(ld).not.toHaveProperty("image");
    expect(ld).not.toHaveProperty("brand");
    expect(ld).not.toHaveProperty("description");
    expect(ld).not.toHaveProperty("gtin");
  });

  it("niciun câmp de cost nu poate apărea (intrarea nu are cost)", () => {
    const text = jsonLdText(
      productLd({
        ...base,
        variants: [{ sku: "S", ean: null, amount: 100, availability: av("in_stock") }],
      }),
    );
    expect(text).not.toMatch(/cost/i);
  });
});

describe("organizationLd / websiteLd", () => {
  it("Organization cu adresă și contact doar când există; WebSite cu SearchAction pe adresa reală", () => {
    const empty = organizationLd({
      base: BASE,
      name: "Magazin",
      legalName: "",
      logo: null,
      address: { street: "", city: "", county: "", postalCode: "", country: "RO" },
      phone: "",
      email: "",
    });
    expect(empty).not.toHaveProperty("address");
    expect(empty).not.toHaveProperty("contactPoint");
    const full = organizationLd({
      base: BASE,
      name: "Magazin",
      legalName: "Magazin SRL",
      logo: "https://cdn.test/logo.png",
      address: {
        street: "Str. 1",
        city: "București",
        county: "B",
        postalCode: "010101",
        country: "RO",
      },
      phone: "0700 000 000",
      email: "a@b.ro",
    });
    expect(full).toMatchObject({
      legalName: "Magazin SRL",
      address: { addressLocality: "București" },
      contactPoint: { telephone: "0700 000 000" },
    });
    expect(websiteLd(BASE, "Magazin")).toMatchObject({
      potentialAction: {
        target: { urlTemplate: "https://magazin.test/cautare?q={search_term_string}" },
      },
    });
  });
});

describe("Product: recenzii, politica de retur și valabilitatea promoției (Faza 17d)", () => {
  const av = (state: "in_stock") => ({
    state,
    purchasable: true,
    leadTimeDays: null,
    remainingSteps: null,
  });
  const base = {
    base: "https://magazin.test",
    href: "/produs/pompa",
    name: "Pompă",
    description: "Descriere",
    images: [],
    brand: null,
    currency: "RON",
    variants: [{ sku: "S1", ean: null, amount: 15000, availability: av("in_stock") }],
  };
  const review = (over: Record<string, unknown> = {}) => ({
    rating: 4,
    title: "Foarte bună",
    body: "Merge excelent.",
    displayName: "Ion P.",
    publishedAt: "2031-02-03T10:20:30.000Z",
    ...over,
  });

  it("fără recenzii: nici AggregateRating, nici Review (fără date de rating inventate)", () => {
    for (const rating of [
      undefined,
      null,
      { averageTenths: null, count: 0 },
      { averageTenths: 45, count: 0 },
    ]) {
      const ld = productLd({ ...base, rating, reviews: [] } as never) as Record<string, unknown>;
      expect(ld, JSON.stringify(rating)).not.toHaveProperty("aggregateRating");
      expect(ld).not.toHaveProperty("review");
    }
  });

  it("AggregateRating din sumar: media din zecimi de stea (45 → 4.5), numărul de recenzii, scala 1–5", () => {
    const ld = productLd({
      ...base,
      rating: { averageTenths: 45, count: 12 },
      reviews: [],
    }) as Record<string, unknown>;
    expect(ld["aggregateRating"]).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.5,
      reviewCount: 12,
      bestRating: 5,
      worstRating: 1,
    });
    const whole = productLd({ ...base, rating: { averageTenths: 40, count: 3 }, reviews: [] }) as {
      aggregateRating: { ratingValue: number };
    };
    expect(whole.aggregateRating.ratingValue).toBe(4);
  });

  it("Review: autorul = numele afișat, nota, data publicării (zi), titlul și textul; nimic altceva", () => {
    const ld = productLd({
      ...base,
      rating: { averageTenths: 40, count: 1 },
      reviews: [review()],
    }) as {
      review: Record<string, unknown>[];
    };
    expect(ld.review).toEqual([
      {
        "@type": "Review",
        author: { "@type": "Person", name: "Ion P." },
        datePublished: "2031-02-03",
        name: "Foarte bună",
        reviewBody: "Merge excelent.",
        reviewRating: { "@type": "Rating", ratingValue: 4, bestRating: 5, worstRating: 1 },
      },
    ]);
  });

  it("o recenzie fără titlu nu are câmpul `name`; textul cu < rămâne sigur în script", () => {
    const ld = productLd({
      ...base,
      rating: { averageTenths: 40, count: 1 },
      reviews: [review({ title: null, body: "</script><b>x</b>" })],
    });
    expect((ld as { review: Record<string, unknown>[] }).review[0]).not.toHaveProperty("name");
    expect(jsonLdText(ld)).not.toContain("</script>");
  });

  it("niciun câmp personal: nici emailul, nici identificatori (intrarea nu le are)", () => {
    const text = jsonLdText(
      productLd({ ...base, rating: { averageTenths: 40, count: 1 }, reviews: [review()] }),
    );
    expect(text).not.toMatch(/email|customer|order|@exemplu/i);
  });

  it("politica de retur din setare: MerchantReturnPolicy pe fiecare ofertă, doar când există", () => {
    const without = productLd(base) as { offers: Record<string, unknown> };
    expect(without.offers).not.toHaveProperty("hasMerchantReturnPolicy");
    const withPolicy = productLd({ ...base, returnPolicy: { country: "RO", days: 14 } }) as {
      offers: Record<string, unknown>;
    };
    expect(withPolicy.offers["hasMerchantReturnPolicy"]).toEqual({
      "@type": "MerchantReturnPolicy",
      applicableCountry: "RO",
      returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 14,
    });
  });

  it("priceValidUntil: doar când promoția e activă și are capăt de fereastră; ca zi", () => {
    const ld = productLd({
      ...base,
      variants: [
        {
          sku: "A",
          ean: null,
          amount: 15000,
          availability: av("in_stock"),
          priceValidUntil: "2031-03-31T20:59:59.000Z",
        },
        { sku: "B", ean: null, amount: 20000, availability: av("in_stock"), priceValidUntil: null },
        { sku: "C", ean: null, amount: 20000, availability: av("in_stock") },
      ],
    }) as { offers: Record<string, unknown>[] };
    expect(ld.offers[0]?.["priceValidUntil"]).toBe("2031-03-31");
    expect(ld.offers[1]).not.toHaveProperty("priceValidUntil");
    expect(ld.offers[2]).not.toHaveProperty("priceValidUntil");
  });
});

describe("localBusinessLd (pagina de contact)", () => {
  const input = {
    base: "https://magazin.test",
    name: "Magazinul meu",
    legalName: "Firma SRL",
    logo: "https://magazin.test/logo.png",
    address: {
      street: "Str. Mare 1",
      city: "București",
      county: "București",
      postalCode: "010101",
      country: "RO",
    },
    phone: "0212345678",
    email: "contact@magazin.test",
  };

  it("LocalBusiness cu adresa, telefonul și emailul din setări", () => {
    expect(localBusinessLd(input)).toEqual({
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Magazinul meu",
      url: "https://magazin.test/",
      legalName: "Firma SRL",
      image: "https://magazin.test/logo.png",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Str. Mare 1",
        addressLocality: "București",
        addressRegion: "București",
        postalCode: "010101",
        addressCountry: "RO",
      },
      telephone: "0212345678",
      email: "contact@magazin.test",
    });
  });

  it("fără adresă (nici stradă, nici oraș): niciun LocalBusiness", () => {
    expect(
      localBusinessLd({ ...input, address: { ...input.address, street: "", city: "" } }),
    ).toBeNull();
  });

  it("câmpurile goale lipsesc, nu apar ca șiruri goale", () => {
    const ld = localBusinessLd({
      ...input,
      legalName: "",
      logo: null,
      phone: "",
      email: "",
    }) as Record<string, unknown>;
    for (const key of ["legalName", "image", "telephone", "email"])
      expect(ld).not.toHaveProperty(key);
  });
});

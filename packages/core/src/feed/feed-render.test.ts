import { describe, expect, it } from "vitest";
import { xmlProblems } from "../test-utils/xml-check";
import { renderGoogleFeed, type FeedItem } from "./feed-render";

const item = (over: Partial<FeedItem> = {}): FeedItem => ({
  id: "SKU-1",
  itemGroupId: null,
  title: "Pompă de căldură",
  description: "O pompă bună.",
  link: "https://magazin.test/produs/pompa",
  imageLink: "https://magazin.test/media/a.jpg",
  additionalImageLinks: [],
  availability: "in_stock",
  availabilityDate: null,
  price: "199.00 RON",
  salePrice: null,
  salePriceEffectiveDate: null,
  brand: "Marca",
  gtin: "4006381333931",
  mpn: "MPN-1",
  condition: "new",
  googleProductCategory: null,
  productType: null,
  shippingWeight: null,
  ...over,
});

const channel = { title: "Magazinul meu", link: "https://magazin.test", description: "Produse" };

describe("renderGoogleFeed: structura RSS 2.0 cu spațiul de nume Google", () => {
  it("antet, canal și un element pe produs; câmpurile obligatorii în ordinea fixă", () => {
    const xml = renderGoogleFeed(channel, [item()]);
    expect(xmlProblems(xml)).toEqual([]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">');
    expect(xml).toContain("<g:id>SKU-1</g:id>");
    expect(xml).toContain("<g:price>199.00 RON</g:price>");
    expect(xml).toContain("<g:availability>in_stock</g:availability>");
    expect(xml).toContain("<g:gtin>4006381333931</g:gtin>");
    expect(xml).toContain("<g:condition>new</g:condition>");
    expect(xml).toContain("<g:brand>Marca</g:brand>");
    expect(xml).toContain("<g:mpn>MPN-1</g:mpn>");
    expect(xml).not.toContain("<g:sale_price>");
    expect(xml).not.toContain("<g:item_group_id>");
    expect(xml).not.toContain("<g:shipping>");
  });

  it("fără GTIN: identifier_exists=no, fără g:gtin; fără MPN: fără g:mpn; cu GTIN: fără identifier_exists", () => {
    const bare = renderGoogleFeed(channel, [item({ gtin: null, mpn: null })]);
    expect(xmlProblems(bare)).toEqual([]);
    expect(bare).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(bare).not.toContain("<g:gtin");
    expect(bare).not.toContain("<g:mpn");
    const withMpn = renderGoogleFeed(channel, [item({ gtin: null })]);
    expect(withMpn).toContain("<g:mpn>MPN-1</g:mpn>");
    expect(withMpn).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(renderGoogleFeed(channel, [item()])).not.toContain("identifier_exists");
  });

  it("fără elemente: un canal valid, fără niciun <item>", () => {
    const xml = renderGoogleFeed(channel, []);
    expect(xmlProblems(xml)).toEqual([]);
    expect(xml).not.toContain("<item>");
  });

  it("câmpurile opționale apar doar când au valoare", () => {
    const xml = renderGoogleFeed(channel, [
      item({
        itemGroupId: "pompa",
        salePrice: "149.00 RON",
        salePriceEffectiveDate: "2031-01-02T03:04:05Z/2031-01-09T23:59:00Z",
        additionalImageLinks: [
          "https://magazin.test/media/b.jpg",
          "https://magazin.test/media/c.jpg",
        ],
        googleProductCategory: "Home & Garden > Pool & Spa",
        productType: "Piscine > Pompe",
        shippingWeight: "5400 g",
        availability: "backorder",
        availabilityDate: "2031-01-20T00:00:00Z",
      }),
    ]);
    expect(xmlProblems(xml)).toEqual([]);
    expect(xml).toContain("<g:item_group_id>pompa</g:item_group_id>");
    expect(xml).toContain("<g:sale_price>149.00 RON</g:sale_price>");
    expect(xml).toContain(
      "<g:sale_price_effective_date>2031-01-02T03:04:05Z/2031-01-09T23:59:00Z</g:sale_price_effective_date>",
    );
    expect(xml.match(/<g:additional_image_link>/g)).toHaveLength(2);
    expect(xml).toContain(
      "<g:google_product_category>Home &amp; Garden &gt; Pool &amp; Spa</g:google_product_category>",
    );
    expect(xml).toContain("<g:product_type>Piscine &gt; Pompe</g:product_type>");
    expect(xml).toContain("<g:shipping_weight>5400 g</g:shipping_weight>");
    expect(xml).toContain("<g:availability>backorder</g:availability>");
    expect(xml).toContain("<g:availability_date>2031-01-20T00:00:00Z</g:availability_date>");
  });

  it("cel mult 10 imagini suplimentare", () => {
    const many = Array.from({ length: 14 }, (_v, i) => `https://magazin.test/media/${i}.jpg`);
    const xml = renderGoogleFeed(channel, [item({ additionalImageLinks: many })]);
    expect(xml.match(/<g:additional_image_link>/g)).toHaveLength(10);
  });

  it("textele neobișnuite rămân XML valid: &, <, ghilimele, emoji, diacritice, cifre, caractere de control", () => {
    const weird = [
      'Tom & Jerry <script>alert("x")</script>',
      "Ghilimele 'simple' și \"duble\"",
      "Emoji 😀 și diacritice ăâîșț ĂÂÎȘȚ 12345",
      "Control \u0000\u0001\u0008\u000b\u001f amestecat",
      "CDATA ]]> încercare",
      "Entitate &amp; deja scrisă &#x41; &unknown;",
      "Surogat singur \uD800 și \uDC00",
    ];
    for (const text of weird) {
      const xml = renderGoogleFeed({ ...channel, title: text, description: text }, [
        item({ title: text, description: text, brand: text, mpn: text, productType: text }),
      ]);
      expect(xmlProblems(xml), text).toEqual([]);
    }
  });

  it("niciun câmp intern nu poate ajunge în feed: elementul are doar câmpurile din tip", () => {
    const xml = renderGoogleFeed(channel, [item()]);
    // «in_stock» / «out_of_stock» sunt valori Google ale disponibilității, nu cantități
    const withoutAvailability = xml.replace(/<g:availability>[^<]*<\/g:availability>/g, "");
    expect(withoutAvailability).not.toMatch(/cost|stoc|stock|partner|partener|quantity/i);
  });
});

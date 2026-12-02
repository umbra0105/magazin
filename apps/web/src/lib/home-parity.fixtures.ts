/**
 * Datele fixe ale testului de paritate al paginii de start (Faza 16a): același catalog și același cadru pentru pagina
 * veche (din cod) și pentru cea din blocuri. Doar pentru teste.
 */
export const PARITY_FORMAT = {
  showSalePricing: false,
  productsPerPage: 24,
  lowStockSteps: 3,
  defaultLeadTimeDays: 7,
  currency: "RON",
  locale: "ro-RO",
};

const image = (name: string) => ({
  src: `/media/${name}.webp`,
  width: 800,
  height: 600,
  alt: `Poză ${name}`,
});

const product = (id: string, amount: number, withImage: boolean) => ({
  id,
  slug: `produs-${id}`,
  title: `Produs ${id}`,
  brandName: "Marca A",
  image: withImage ? image(id) : null,
  price: { amount, compareAt: null, isRange: false },
  availability: { state: "in_stock", purchasable: true, leadTimeDays: null, remainingSteps: null },
  energyClass: null,
  variantId: `v-${id}`,
  purchaseInput: "quantity",
});

export const PARITY_PRODUCTS = {
  items: [product("a", 19900, true), product("b", 549900, true), product("c", 999900, false)],
  total: 3,
};

export const PARITY_BRANDS = [
  { id: "brand-a", name: "Marca A", slug: "marca-a", productCount: 3 },
  { id: "brand-b", name: "Marca B", slug: "marca-b", productCount: 1 },
];

const category = (id: string, withImage: boolean) => ({
  id,
  name: `Categoria ${id}`,
  href: `/categorie/${id}`,
  image: withImage ? image(`cat-${id}`) : null,
  children: [],
});

export const PARITY_CHROME = {
  storeName: "Magazinul de Test",
  tagline: "Totul pentru piscina ta",
  logoUrl: "/media/logo.png",
  menu: ["x", "y", "z"].map((id, index) => category(id, index === 0)),
  cardLayout: "vertical",
  slots: { search: "active", cart: "active", wishlist: "hidden" },
};

export const PARITY_COMPANY = {
  legalName: "Firma Test S.R.L.",
  address: {
    street: "Strada 1",
    city: "Alba Iulia",
    county: "Alba",
    postalCode: "510000",
    country: "RO",
  },
  phone: "0700 000 000",
  email: "contact@exemplu.test",
};

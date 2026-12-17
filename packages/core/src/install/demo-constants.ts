/**
 * Datele demo ale asistentului (Faza 18c): date de EXEMPLU, neutre, nu configurare. Prețurile sunt brute, în bani.
 * EAN-urile folosesc prefixul 200, din intervalul GS1 de uz intern (nu pot coincide cu un cod al unui producător).
 */
export interface DemoProduct {
  title: string;
  /** Preț brut în bani. */
  price: number;
}

export interface DemoCategory {
  name: string;
  products: readonly DemoProduct[];
}

export const DEMO_CATEGORIES: readonly DemoCategory[] = [
  {
    name: "Demo · Unelte",
    products: [
      { title: "Ciocan demo 500 g", price: 4_900 },
      { title: "Șurubelniță demo cu două capete", price: 1_900 },
      { title: "Clește demo universal", price: 3_500 },
      { title: "Ruletă demo 5 m", price: 2_200 },
    ],
  },
  {
    name: "Demo · Casă",
    products: [
      { title: "Lampă demo de birou", price: 8_900 },
      { title: "Coș demo de depozitare", price: 4_500 },
      { title: "Cuier demo de perete", price: 3_900 },
      { title: "Raft demo cu trei nivele", price: 12_900 },
    ],
  },
  {
    name: "Demo · Grădină",
    products: [
      { title: "Stropitoare demo 10 l", price: 3_200 },
      { title: "Mănuși demo de grădinărit", price: 1_500 },
      { title: "Ghiveci demo din ceramică", price: 2_700 },
      { title: "Furtun demo 20 m", price: 7_900 },
    ],
  },
  {
    name: "Demo · Birou",
    products: [
      { title: "Caiet demo A5", price: 900 },
      { title: "Set demo de pixuri", price: 1_200 },
      { title: "Organizator demo de birou", price: 5_400 },
      { title: "Scaun demo ergonomic", price: 49_900 },
    ],
  },
  {
    name: "Demo · Accesorii",
    products: [
      { title: "Sticlă demo reutilizabilă", price: 4_200 },
      { title: "Rucsac demo de oraș", price: 15_900 },
      { title: "Umbrelă demo compactă", price: 3_700 },
      { title: "Breloc demo metalic", price: 700 },
    ],
  },
];

/** EAN-13 valid, din intervalul de uz intern (`200…`). */
export function demoEan(index: number): string {
  const digits = `200${String(index).padStart(9, "0")}`;
  const sum = [...digits].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return `${digits}${(10 - (sum % 10)) % 10}`;
}

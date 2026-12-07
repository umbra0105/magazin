import { notFound } from "next/navigation";
import { ConsentGate } from "@/components/storefront/consent-gate";
import type { ThirdPartyScript } from "@/lib/third-party-scripts";

/**
 * HARNESS DOAR PENTRU TESTE (E2E): scripturi «de la altă firmă» de probă, puse prin aceeași poartă ca cele reale. Adresele
 * nu există (testul le interceptează). Extensia `.e2e.tsx` e inclusă doar în dezvoltare sau cu `E2E_HARNESS=1`; a doua
 * barieră: în producție fără variabilă, 404.
 */
const SCRIPTS: readonly ThirdPartyScript[] = [
  { id: "proba-statistici", category: "analytics", src: "https://scripturi.example.invalid/s.js" },
  {
    id: "proba-eticheta",
    category: "marketing",
    src: "https://scripturi.example.invalid/g.js",
    google: true,
  },
  {
    id: "proba-inline",
    category: "analytics",
    code: "document.body.dataset.probaInline = String(Number(document.body.dataset.probaInline || 0) + 1);",
  },
];

export default function ConsentHarness() {
  if (process.env.NODE_ENV === "production" && process.env["E2E_HARNESS"] !== "1") notFound();
  return (
    <>
      <h1>Probă de consimțământ</h1>
      <ConsentGate scripts={SCRIPTS} />
    </>
  );
}

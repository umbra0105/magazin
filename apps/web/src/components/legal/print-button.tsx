"use client";

import { StoreButton } from "@ecom/ui";

/**
 * «Imprimă» pentru formularul de retragere: cât ține tipărirea, `data-print` pe rădăcină spune foii de stil să lase doar
 * formularul. Tipărirea obișnuită a paginii (din meniul browserului) rămâne întreagă.
 */
export function PrintWithdrawalButton({ label }: { label: string }) {
  const print = () => {
    const root = document.documentElement;
    const done = () => {
      delete root.dataset["print"];
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    root.dataset["print"] = "withdrawal";
    window.print();
  };
  return (
    <StoreButton
      type="button"
      variant="secondary"
      className="self-start print:hidden"
      onClick={print}
    >
      {label}
    </StoreButton>
  );
}

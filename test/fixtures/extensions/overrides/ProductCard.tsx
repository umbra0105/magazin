/**
 * Extensie de interfață DE PROBĂ (Faza 19): înlocuiește cardul de produs păstrând cardul de bază și adăugând un marcaj ascuns,
 * ca testele E2E să vadă că înlocuirea s-a aplicat fără să schimbe aspectul. Trăiește în fixture-urile de test; NU e în `extensions/`.
 */
import { ProductCard as BaseProductCard, type ProductCardProps } from "@ecom/ui";

export default function ProductCard(props: ProductCardProps) {
  return (
    <>
      <BaseProductCard {...props} />
      <span hidden data-ext-override="ProductCard" />
    </>
  );
}

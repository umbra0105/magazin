import { storeRo } from "./store-ro";

/**
 * Mesajele pentru componentele client ale paginilor publice. Se importă de aici, nu din `@/messages`, care aduce și toate
 * textele de administrare (testul de arhitectură `store-bundle` păzește regula).
 */
export function getStoreMessages(): typeof storeRo {
  return storeRo;
}

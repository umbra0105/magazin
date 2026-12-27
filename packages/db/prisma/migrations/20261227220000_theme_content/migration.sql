-- Mini-faza `tema-piatra-apa`: DOAR coloane noi, fără nicio atingere a datelor existente.
--  * `page.placement` / `page.publishedPlacement`: pagina care se afișează pe o pagină a magazinului (lista de lucrări sau
--    contactul) în loc de adresa ei; ciornă și variantă publicată, ca restul paginii;
--  * `menu_item.hidden`: elementul rămâne în meniu, dar nu se arată;
--  * `menu_key_check` primește și meniul `footer-services` (doar lărgire, fără atingerea datelor).
BEGIN;

ALTER TABLE "page" ADD COLUMN "placement" TEXT;
ALTER TABLE "page" ADD COLUMN "publishedPlacement" TEXT;
ALTER TABLE "menu_item" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;

-- cel mult o pagină (ciornă) și una publicată pe fiecare loc
CREATE UNIQUE INDEX "page_placement_key" ON "page"("placement");
CREATE UNIQUE INDEX "page_publishedPlacement_key" ON "page"("publishedPlacement");

-- comparații explicite cu NULL: un CHECK cu rezultat NULL trece
ALTER TABLE "page" ADD CONSTRAINT "page_placement_check" CHECK (
  "placement" IS NULL OR ("placement" IN ('works', 'contact') AND "key" IS NULL)
);
ALTER TABLE "page" ADD CONSTRAINT "page_published_placement_check" CHECK (
  "publishedPlacement" IS NULL
  OR ("publishedPlacement" IN ('works', 'contact') AND "key" IS NULL AND "status" = 'published')
);

ALTER TABLE "menu" DROP CONSTRAINT "menu_key_check";
ALTER TABLE "menu" ADD CONSTRAINT "menu_key_check" CHECK (
  "key" IN ('footer-info', 'footer-legal', 'header-extra', 'footer-services')
);

COMMIT;

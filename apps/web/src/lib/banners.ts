import { unstable_cache } from "next/cache";
import {
  CATALOG_TAG,
  CMS_TAG,
  pickBanner,
  readBannerCandidates,
  type BannerPlacement,
  type PublicBanner,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getStorage } from "./media";

/**
 * Bannerele vitrinei (Faza 16c): lista celor pornite și neîncheiate stă în cache cel mult 60 de secunde (și se invalidează
 * la orice scriere din admin, etichetele `cms` și `catalog`, pentru imagini). Care se vede se alege la fiecare afișare, cu
 * ora de atunci, deci intrarea și ieșirea din interval nu cer nicio salvare.
 */
const readCandidatesCached = unstable_cache(
  () => readBannerCandidates(getDb(), getStorage(), new Date()),
  ["cms-banners"],
  { tags: [CMS_TAG, CATALOG_TAG], revalidate: 60 },
);

/** Bannerul de afișat acum pe un loc; o eroare de citire nu strică pagina (fără banner). */
export async function getActiveBanner(placement: BannerPlacement): Promise<PublicBanner | null> {
  try {
    return pickBanner(await readCandidatesCached(), placement, Date.now());
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi bannerele vitrinei");
    return null;
  }
}

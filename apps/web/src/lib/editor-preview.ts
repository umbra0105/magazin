import { draftMode, headers } from "next/headers";
import { cache } from "react";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { can, type StorePreview } from "@ecom/core";
import { getLogger } from "@ecom/shared";
import { markText } from "@/messages/editable/marks";
import { setRequestTexts, type TextOverlay } from "@/messages/editable/text-store";
import { PREVIEW_PARAM } from "./editor-paths";
import { PATHNAME_HEADER } from "./route-guard";
import { getCurrentSubject } from "./session";
import { getStoreContentService } from "./store-content";

/**
 * Previzualizarea ciornei magazinului, pe paginile adevărate, doar în cadrul editorului. Se cer toate trei: modul de editare
 * (`draftMode`), parametrul din adresă și o sesiune cu drept de conținut. Altfel pagina e cea publică.
 */
const overlays = new WeakMap<object, TextOverlay>();

setRequestTexts(() => {
  const request = workAsyncStorage.getStore();
  return (request && overlays.get(request)) ?? null;
});

export const getEditorPreview = cache(async (): Promise<StorePreview | null> => {
  // la vizitatori `draftMode` e oprit, deci nu se citesc nici antete, nici sesiunea, iar paginile rămân în cache
  if (!(await draftMode()).isEnabled) return null;
  const path = (await headers()).get(PATHNAME_HEADER) ?? "";
  if (!new URLSearchParams(path.split("?")[1] ?? "").has(PREVIEW_PARAM)) return null;
  try {
    const subject = await getCurrentSubject();
    if (!subject || !can(subject, "content.read")) return null;
    const preview = await getStoreContentService().preview(subject);
    const request = workAsyncStorage.getStore();
    if (request) overlays.set(request, { texts: preview.texts, decorate: markText });
    return preview;
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot pregăti previzualizarea ciornei");
    return null;
  }
});

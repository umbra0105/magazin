import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { setPublishedTexts } from "@/messages/editable/text-store";

/** La pornirea serverului: textele publicate, ca acțiunile de server să nu aștepte prima pagină. Niciodată o oprire. */
export async function loadStoreTextsAtStartup(): Promise<void> {
  try {
    const row = await getDb().storeContent.findUnique({ where: { key: "default" } });
    if (row) setPublishedTexts(row.texts as Record<string, string>);
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi textele publicate la pornire");
  }
}

import { handleContentPackage } from "@ecom/core";
import { getContentPackageDeps } from "@/lib/content-package";

export const dynamic = "force-dynamic";
// arhiva se citește și imaginile se procesează în Node.js, nu în Edge.
export const runtime = "nodejs";

/**
 * Verificarea și încărcarea unui pachet de conținut. Toată logica (origine, sesiune, permisiuni, limită de cereri, mărime
 * în timpul citirii, verificarea arhivei) e în `handleContentPackage` din `@ecom/core`.
 */
export async function POST(request: Request): Promise<Response> {
  return handleContentPackage(request, getContentPackageDeps());
}

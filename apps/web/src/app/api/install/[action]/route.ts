import { installHandlerDeps } from "@/lib/install";
import { handleInstallRequest } from "@/lib/install-handler";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Acțiunile asistentului de instalare (Faza 18c); 404 după instalare. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
): Promise<Response> {
  return handleInstallRequest(request, (await params).action, installHandlerDeps());
}

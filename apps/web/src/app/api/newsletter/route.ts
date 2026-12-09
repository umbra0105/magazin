import { loadEnv } from "@ecom/config";
import { resolveClientIp } from "@ecom/core";
import { ValidationError, getLogger } from "@ecom/shared";
import { getNewsletterService } from "@/lib/newsletter";
import { getSettings } from "@/lib/services";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
/** O adresă și câmpul-capcană încap în câțiva kilobyți; peste, cererea nu e de la formular. */
const MAX_BODY_BYTES = 4 * 1024;

const reply = (status: number, body: Record<string, unknown>, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...extra } });

/**
 * Înscrierea la newsletter din subsolul vitrinei (public, Faza 17c). Aici: aceeași origine, corp mic, IP de încredere. Validarea,
 * limitele și apărarea contra spamului sunt în `NewsletterService`. Răspunsul e ACELAȘI pentru o adresă nouă, în așteptare,
 * confirmată sau dezabonată și pentru un robot prins în capcană: nu spune nimic despre adresă. Cu funcția oprită: 404 (nu există
 * rută). În loguri nu intră nimic din cerere.
 */
export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(loadEnv().APP_URL).origin) {
    return reply(403, { code: "FORBIDDEN_ORIGIN" });
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return reply(413, { code: "TOO_LARGE" });
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return reply(413, { code: "TOO_LARGE" });
  let input: { email?: unknown; website?: unknown };
  try {
    input = JSON.parse(text) as typeof input;
  } catch {
    return reply(400, { code: "VALIDATION" });
  }
  if (typeof input !== "object" || input === null) return reply(400, { code: "VALIDATION" });

  try {
    const { trustedProxyHops } = await getSettings().getGroup("auth");
    const ip = resolveClientIp(request.headers, trustedProxyHops);
    const result = await getNewsletterService().subscribe(
      {
        email: typeof input.email === "string" ? input.email : "",
        source: "footer",
        ...(typeof input.website === "string" && { website: input.website }),
      },
      { ip },
    );
    if (result.outcome === "disabled") return reply(404, { code: "NOT_FOUND" });
    if (result.outcome === "limited") {
      return reply(
        429,
        { code: "RATE_LIMITED" },
        { "Retry-After": String(result.retryAfterSeconds ?? 60) },
      );
    }
    return reply(200, { status: "received" });
  } catch (error) {
    if (error instanceof ValidationError) return reply(400, { code: "VALIDATION" });
    const { name, code } = error as { name?: unknown; code?: unknown };
    getLogger().error({ name, code }, "înscrierea la newsletter a eșuat");
    return reply(500, { code: "INTERNAL" });
  }
}

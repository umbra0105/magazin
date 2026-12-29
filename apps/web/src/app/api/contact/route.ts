import { loadEnv } from "@ecom/config";
import { resolveClientIp } from "@ecom/core";
import { ValidationError, getLogger } from "@ecom/shared";
import { getContactService } from "@/lib/contact";
import { getSettings } from "@/lib/services";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
/** 5000 de caractere de mesaj încap și cu diacritice; peste, cererea nu e de la formular. */
const MAX_BODY_BYTES = 32 * 1024;

const reply = (status: number, body: Record<string, unknown>, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...extra } });

/**
 * Formularul de contact (public, Faza 16c). Aici: aceeași origine, corp mic, IP de încredere. Validarea, limitele și
 * apărarea contra spamului sunt în `ContactService`. Răspunsul e același pentru un mesaj primit, unul marcat spam și un
 * robot prins în capcană: nu dezvăluie ce s-a întâmplat înăuntru. În loguri nu intră nimic din cerere.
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
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return reply(400, { code: "VALIDATION" });
  }

  try {
    const auth = await getSettings().getGroup("auth");
    const ip = resolveClientIp(request.headers, auth);
    const result = await getContactService().submit(input, { ip });
    if (result.outcome === "limited") {
      return reply(
        429,
        { code: "RATE_LIMITED" },
        { "Retry-After": String(result.retryAfterSeconds ?? 60) },
      );
    }
    return reply(200, { status: "received" });
  } catch (error) {
    if (error instanceof ValidationError) {
      const { fields } = (error.details ?? {}) as { fields?: Record<string, string> };
      // doar numele câmpurilor: textele lor din nucleu nu pleacă, formularul le ia din registru
      return reply(400, { code: "VALIDATION", ...(fields && { fields: Object.keys(fields) }) });
    }
    // eroarea bazei de date poate purta rândul întreg în mesaj: în log intră doar felul ei
    const { name, code } = error as { name?: unknown; code?: unknown };
    getLogger().error({ name, code }, "trimiterea formularului de contact a eșuat");
    return reply(500, { code: "INTERNAL" });
  }
}

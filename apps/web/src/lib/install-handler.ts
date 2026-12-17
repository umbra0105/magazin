/**
 * `POST /api/install/*` (Faza 18c): stratul HTTP al asistentului. Ordinea: poarta (instalare încheiată → 404, orice ar fi
 * cererea), originea (CSRF), apoi asistentul, care verifică sesiunea și ordinea pașilor. Codul și parola vin doar în corpul
 * unui POST și nu ajung în răspunsuri, antete sau jurnale.
 */
import {
  INSTALL_IMAGE_MAX_BYTES,
  INSTALL_SESSION_TTL_SECONDS,
  InstallClosedError,
  InstallSessionError,
  InstallStepError,
  InstallUnavailableError,
  MEDIA_ERROR_STATUS,
  MediaError,
  RateLimitedError,
  isSameOriginRequest,
  readBodyWithLimit,
  type InstallWizard,
} from "@ecom/core";
import { ValidationError, getLogger } from "@ecom/shared";
import { INSTALL_COOKIE_NAME } from "@ecom/shared/cookies";
import { NextResponse } from "next/server";

export const INSTALL_COOKIE = INSTALL_COOKIE_NAME;
const MAX_JSON_BYTES = 64 * 1024;

export interface InstallHandlerDeps {
  wizard: InstallWizard;
  /** `APP_URL`. */
  appUrl: string;
  clientIp: (headers: Headers) => Promise<string | null>;
  smtp: {
    save: (input: unknown) => Promise<unknown>;
    testConnection: () => Promise<unknown>;
    sendTest: (input: unknown) => Promise<unknown>;
  };
}

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): NextResponse =>
  NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });

const empty = (status: number): Response => new Response(null, { status, headers: NO_STORE });

/** Pune (sau, cu `token` gol, șterge) cookie-ul sesiunii asistentului. */
function withSession(response: NextResponse, token: string, appUrl: string): NextResponse {
  response.cookies.set(INSTALL_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: appUrl.startsWith("https:"),
    path: "/",
    maxAge: token === "" ? 0 : INSTALL_SESSION_TTL_SECONDS,
  });
  return response;
}

export function tokenFrom(headers: Headers): string | undefined {
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === INSTALL_COOKIE) return part.slice(eq + 1).trim();
  }
  return undefined;
}

async function readJson(request: Request): Promise<unknown> {
  const bytes = await readBodyWithLimit(request, MAX_JSON_BYTES);
  return JSON.parse(bytes.toString("utf8")) as unknown;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function fileName(header: string | null): string {
  try {
    return decodeURIComponent(header ?? "");
  } catch {
    return "";
  }
}

export async function handleInstallRequest(
  request: Request,
  action: string,
  deps: InstallHandlerDeps,
): Promise<Response> {
  const { wizard } = deps;
  try {
    await wizard.assertOpen();
    if (!isSameOriginRequest(request.headers, deps.appUrl)) return empty(403);
    const token = tokenFrom(request.headers);

    if (action === "code") {
      const body = (await readJson(request)) as { code?: unknown } | null;
      const result = await wizard.enterCode(text(body?.code), await deps.clientIp(request.headers));
      if (!result.ok) return json({ ok: false, errors: { code: "code" } });
      return withSession(json({ ok: true }), result.token, deps.appUrl);
    }

    let result: unknown;
    switch (action) {
      case "requirements":
        result = await wizard.confirmRequirements(token);
        break;
      case "store":
        result = await wizard.saveStore(token, await readJson(request));
        break;
      case "company":
        result = await wizard.saveCompany(token, await readJson(request));
        break;
      case "preview":
        result = await wizard.previewAppearance(token, await readJson(request));
        break;
      case "appearance":
        result = await wizard.saveAppearance(token, await readJson(request));
        break;
      case "upload": {
        await wizard.assertStep(token, "appearance");
        const bytes = await readBodyWithLimit(request, INSTALL_IMAGE_MAX_BYTES);
        const uploaded = await wizard.uploadImage(
          token,
          bytes,
          fileName(request.headers.get("x-file-name")),
        );
        result = { ok: true, ...uploaded };
        break;
      }
      case "smtp-save":
        await wizard.assertStep(token, "email");
        result = await deps.smtp.save(await readJson(request));
        break;
      case "smtp-test":
        await wizard.assertStep(token, "email");
        result = await deps.smtp.testConnection();
        break;
      case "smtp-test-email":
        await wizard.assertStep(token, "email");
        result = await deps.smtp.sendTest(await readJson(request));
        break;
      case "email":
        result = await wizard.runStep(token, "email", async () => undefined);
        break;
      case "content":
        result = await wizard.saveContent(token, await readJson(request));
        break;
      case "finalize": {
        const done = await wizard.finalize(token, await readJson(request));
        return done.ok ? withSession(json(done), "", deps.appUrl) : json(done);
      }
      default:
        return empty(404);
    }
    const renewed = await wizard.renewSession(token);
    return renewed ? withSession(json(result), renewed, deps.appUrl) : json(result);
  } catch (error) {
    return failure(error, action);
  }
}

function failure(error: unknown, action: string): Response {
  if (error instanceof InstallClosedError) return empty(404);
  if (error instanceof InstallSessionError) return json({ error: "session" }, 401);
  if (error instanceof InstallStepError) return json({ error: "step" }, 409);
  if (error instanceof InstallUnavailableError) return json({ error: "database" }, 503);
  if (error instanceof RateLimitedError) {
    return json({ error: "rate" }, 429, { "Retry-After": String(error.retryAfterSeconds) });
  }
  if (error instanceof MediaError) {
    return json({ error: error.code }, MEDIA_ERROR_STATUS[error.code]);
  }
  if (error instanceof SyntaxError || error instanceof ValidationError) {
    return json({ error: "invalid" }, 400);
  }
  // doar tipul erorii: mesajul poate repeta ce a trimis omul
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  getLogger().error({ action, errorName: name, errorCode: code }, "asistentul de instalare: eșec");
  return json({ error: "failed" }, 500);
}

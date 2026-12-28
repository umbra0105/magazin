import { getLogger } from "@ecom/shared";
import type { AuditService } from "../../audit/audit-service";
import { resolveClientIp, type ProxyTrust } from "../../auth/client-ip";
import { isSameOriginRequest } from "../../auth/request-origin";
import { readBodyWithLimit } from "../../media/body";
import { isMediaError } from "../../media/errors";
import type { MediaUploadGuard } from "../../media/upload-guard";
import { can, type PermissionSubject } from "../../rbac/can";
import { MAX_PACKAGE_BYTES } from "./format";
import { ContentPackageError } from "./read";
import type { ContentPackageService } from "./service";

export interface ContentPackageHandlerDeps {
  getSubject: () => Promise<PermissionSubject | null>;
  getProxy: () => Promise<ProxyTrust>;
  appUrl: string;
  guard: () => Promise<MediaUploadGuard>;
  service: Pick<ContentPackageService, "plan" | "apply">;
  audit: AuditService;
  maxBytes?: number;
}

/** Permisiunile cerute de o încărcare: pagini și lucrări, fișiere media, setările temei. */
export const CONTENT_PACKAGE_PERMISSIONS = [
  "content.write",
  "media.write",
  "settings.write",
] as const;

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (body: unknown, status: number, extra: Record<string, string> = {}): Response =>
  Response.json(body, { status, headers: { ...NO_STORE, ...extra } });

/**
 * `POST /api/admin/content-package?step=check|apply` — corpul cererii e arhiva. Ordinea: origine (CSRF), sesiune,
 * permisiuni, limită de cereri, mărime în timpul citirii, apoi verificarea conținutului. `check` nu scrie nimic.
 * Rută API, nu server action (fișierul e mai mare decât limita acțiunilor), deci își face singură verificările.
 */
export async function handleContentPackage(
  request: Request,
  deps: ContentPackageHandlerDeps,
): Promise<Response> {
  const subject = await deps.getSubject();
  const ip = resolveClientIp(request.headers, await deps.getProxy());
  const guard = await deps.guard();

  const refuse = async (
    status: number,
    body: Record<string, unknown>,
    reason: string,
    headers: Record<string, string> = {},
  ): Promise<Response> => {
    try {
      if (await guard.allowRefusedAudit(ip)) {
        await deps.audit.record({
          actorId: subject?.userId ?? null,
          actorLabel: subject?.email ?? null,
          action: "cms.package.apply",
          entity: "content_package",
          entityId: null,
          outcome: "denied",
          after: { reason },
        });
      }
    } catch (error) {
      getLogger().error({ err: error, reason }, "înregistrarea refuzului de pachet a eșuat");
    }
    return json(body, status, headers);
  };

  if (!isSameOriginRequest(request.headers, deps.appUrl))
    return refuse(403, { code: "ORIGIN_INVALID" }, "origin_mismatch");
  if (!subject) return refuse(401, { code: "AUTH_UNAUTHENTICATED" }, "unauthenticated");
  if (!CONTENT_PACKAGE_PERMISSIONS.every((permission) => can(subject, permission)))
    return refuse(403, { code: "AUTH_FORBIDDEN" }, "forbidden");

  const step = new URL(request.url).searchParams.get("step");
  if (step !== "check" && step !== "apply") return json({ code: "VALIDATION_ERROR" }, 400);

  try {
    await guard.checkUpload(subject.userId, ip);
  } catch (error) {
    if ((error as { code?: unknown }).code === "AUTH_RATE_LIMITED") {
      const retryAfter = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
      return refuse(429, { code: "AUTH_RATE_LIMITED" }, "rate_limited", {
        "Retry-After": String(typeof retryAfter === "number" ? retryAfter : 60),
      });
    }
    throw error;
  }

  try {
    const bytes = await readBodyWithLimit(request, deps.maxBytes ?? MAX_PACKAGE_BYTES);
    const plan =
      step === "check"
        ? await deps.service.plan(subject, bytes)
        : await deps.service.apply(subject, bytes);
    return json({ plan }, 200);
  } catch (error) {
    if (isMediaError(error)) {
      return error.code === "MEDIA_TOO_LARGE"
        ? refuse(413, { code: "CMS_PACKAGE_TOO_LARGE" }, "too_large")
        : refuse(400, { code: "CMS_PACKAGE_INVALID" }, "empty");
    }
    if (error instanceof ContentPackageError) {
      return refuse(
        400,
        { code: error.code, message: error.message, problems: error.problems },
        "invalid",
      );
    }
    getLogger().error({ err: error }, "încărcarea pachetului de conținut a eșuat");
    return json({ code: "CMS_PACKAGE_FAILED" }, 500);
  }
}

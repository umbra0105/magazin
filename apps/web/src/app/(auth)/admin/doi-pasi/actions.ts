"use server";

import { headers } from "next/headers";
import { encode } from "uqr";
import { z } from "zod";
import { hasAdminAccess } from "@ecom/core";
import { getAuth } from "@/lib/services";
import { getCurrentResolution } from "@/lib/session";

export type TwoFactorSetupStart =
  | {
      ok: true;
      qr: { size: number; path: string };
      /** Cheia pentru introducere manuală, în grupuri de câte 4. */
      key: string;
      backupCodes: string[];
    }
  | { ok: false; reason: "password" | "already" | "session" | "rate" | "generic" };

/**
 * Pornește configurarea 2FA pentru contul PROPRIU. Nu trece prin `withPermission`: un administrator obligat să o configureze
 * nu are încă drept la nicio acțiune de admin. Cere o sesiune de administrare validă; parola o verifică better-auth, iar
 * hook-urile din `@ecom/core` refuză orice cont fără acces în admin. 2FA pornește abia după un cod corect. Codul QR se
 * desenează aici, pe server; secretul nu ajunge la niciun serviciu extern.
 */
export async function startTwoFactorSetup(password: unknown): Promise<TwoFactorSetupStart> {
  const resolution = await getCurrentResolution();
  if (
    (resolution.status !== "ok" && resolution.status !== "two-factor-setup-required") ||
    !hasAdminAccess(resolution.subject)
  ) {
    return { ok: false, reason: "session" };
  }
  const parsed = z.string().min(1).max(200).safeParse(password);
  if (!parsed.success) return { ok: false, reason: "password" };

  try {
    const auth = await getAuth();
    const result = await auth.api.enableTwoFactor({
      body: { password: parsed.data },
      headers: await headers(),
    });
    if (!("totpURI" in result)) return { ok: false, reason: "generic" };
    const secret = new URL(result.totpURI).searchParams.get("secret") ?? "";
    const qr = encode(result.totpURI, { border: 4 });
    const path = qr.data
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")))
      .join("");
    return {
      ok: true,
      qr: { size: qr.size, path },
      key: secret.match(/.{1,4}/g)?.join(" ") ?? secret,
      backupCodes: result.backupCodes,
    };
  } catch (error) {
    // după formă, nu după clasă (copiile separate din build-ul de producție)
    const failure = error as { statusCode?: number; body?: { code?: string } };
    if (failure.body?.code === "INVALID_PASSWORD") return { ok: false, reason: "password" };
    if (failure.body?.code === "TOTP_ALREADY_ENABLED") return { ok: false, reason: "already" };
    if (failure.statusCode === 429) return { ok: false, reason: "rate" };
    throw error;
  }
}

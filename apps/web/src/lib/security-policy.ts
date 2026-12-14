import { loadEnv } from "@ecom/config";
import { collectCspSources, type CspSourceInput } from "@ecom/core";
import { getLogger } from "@ecom/shared";
import { hstsValue } from "@ecom/shared/security-headers";
import { getDeliveryConfig } from "./digital";
import { getPaymentConfig } from "./payments";
import type { SecurityPolicyConfig } from "./security-policy-probe";
import { getBranding, getFeatureFlags, getSettings } from "./services";
import { GA4_MEASUREMENT_ID } from "./third-party-scripts";

/**
 * Citește din configurația instalării sursele permise de politica de conținut (Faza 18a). Fiecare citire e separată: o
 * integrare care nu se poate citi scoate doar sursele ei (politica rămâne mai strânsă, niciodată mai largă).
 */
async function read<T>(label: string, load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (error) {
    getLogger().warn({ err: error, label }, "politica de securitate: nu pot citi o sursă");
    return fallback;
  }
}

type S3 = NonNullable<CspSourceInput["digitalS3"]>;

async function digitalS3(): Promise<S3 | null> {
  const state = await getDeliveryConfig().state("s3");
  if (!state.configured) return null;
  return {
    endpoint: state.values["endpoint"] ?? "",
    bucket: state.values["bucket"] ?? "",
    forcePathStyle: (state.values["forcePathStyle"] || "true") !== "false",
  };
}

async function bunny(): Promise<boolean> {
  if ((await getSettings().get("digital.videoProvider")) === "bunny") return true;
  return (await getDeliveryConfig().state("bunny")).configured;
}

async function analytics(): Promise<boolean> {
  if (!(await getFeatureFlags().isEnabled("analytics"))) return false;
  const id = await getSettings().get("analytics.measurementId");
  return id !== null && GA4_MEASUREMENT_ID.test(id);
}

function storage(env: ReturnType<typeof loadEnv>): CspSourceInput["storage"] {
  if (env.STORAGE_DRIVER !== "s3") return { driver: "local" };
  return {
    driver: "s3",
    endpoint: env.S3_ENDPOINT,
    publicUrl: env.S3_PUBLIC_URL,
    bucket: env.S3_BUCKET,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
  };
}

export async function readSecurityPolicy(): Promise<SecurityPolicyConfig> {
  const env = loadEnv();
  const [s3, video, card, ga4, sentryDsn, brandingUrls] = await Promise.all([
    read("digital-s3", digitalS3, null),
    read("bunny", bunny, false),
    read("card", () => getPaymentConfig().activeCardProvider(), null),
    read("analytics", analytics, false),
    read("sentry", () => getSettings().get("monitoring.sentryDsn"), ""),
    read(
      "branding",
      async () => {
        const config = await getBranding().getConfig();
        return [config.logoUrl, config.faviconUrl];
      },
      [],
    ),
  ]);
  return {
    sources: collectCspSources({
      appUrl: env.APP_URL,
      storage: storage(env),
      digitalS3: s3,
      bunny: video,
      cardProvider: card,
      analytics: ga4,
      sentryDsn,
      brandingUrls,
    }),
    hsts: hstsValue({ appUrl: env.APP_URL, isProduction: env.NODE_ENV === "production" }),
  };
}

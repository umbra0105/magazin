/**
 * Asistentul de instalare legat de serviciile aplicației (Faza 18c). Toată logica e în `@ecom/core` (`install/`); aici doar
 * dependențele și verificările care ating Redis, stocarea și mediul.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  INSTALLER_ACTOR,
  INSTALLER_SUBJECT,
  checkRequirements,
  createDefaultMenus,
  createDemoData,
  createInstallWizard,
  databaseProbes,
  generateLegalDrafts,
  readInstallCode,
  resolveClientIp,
  type DemoDeps,
  type InstallWizard,
} from "@ecom/core";
import { getDb, type PrismaClient } from "@ecom/db";
import { getAdminWrites, getAudit } from "./admin-writes";
import { getKitService } from "./cms-admin";
import { getCategoryService, getProductLifecycleService, getProductService } from "./catalog";
import type { InstallHandlerDeps } from "./install-handler";
import { getLegalService } from "./legal-admin";
import { getMediaService, getStorage } from "./media";
import { getBranding, getCounterStore, getRedis, getSettings } from "./services";
import { saveSmtpSettings, sendSmtpTest, testSmtpConnection } from "./smtp-admin";

/** Migrațiile din pachet: `apps/web` (dev, standalone) sau rădăcina depozitului. */
function migrationsDir(): string {
  const fromApp = resolve(process.cwd(), "../../packages/db/prisma/migrations");
  return existsSync(fromApp) ? fromApp : resolve(process.cwd(), "packages/db/prisma/migrations");
}

/** Comanda pentru migrațiile lipsă (le rulează pachetul, nu browserul). */
export const MIGRATE_COMMAND =
  "docker compose -f docker/docker-compose.prod.yml --env-file docker/.env run --rm migrate";

export function demoDeps(): DemoDeps {
  return {
    db: getDb(),
    categories: getCategoryService(),
    products: getProductService(),
    lifecycle: getProductLifecycleService(),
    audit: getAudit(),
    settings: getSettings(),
  };
}

export function getInstallWizard(): InstallWizard {
  const production = process.env.NODE_ENV === "production";
  return createInstallWizard({
    db: getDb(),
    transaction: (fn) => getDb().$transaction((tx) => fn(tx as PrismaClient), { timeout: 30_000 }),
    writes: getAdminWrites(),
    settings: getSettings(),
    branding: getBranding(),
    counters: getCounterStore(),
    appKey: process.env.APP_KEY ?? "",
    appUrl: process.env.APP_URL ?? "",
    code: readInstallCode(process.env["INSTALL_CODE"]),
    production,
    requirements: () =>
      checkRequirements({
        nodeVersion: process.versions.node,
        ...databaseProbes(getDb(), migrationsDir()),
        redis: async () => {
          await getRedis().ping();
        },
        storage: async () => {
          const key = `private/install-probe-${randomUUID()}`;
          await getStorage().put(key, Buffer.from("ok"), { contentType: "text/plain" });
          await getStorage().delete(key);
        },
        trustedProxyHops: () => getSettings().get("auth.trustedProxyHops"),
        appKey: process.env.APP_KEY,
        appUrl: process.env.APP_URL,
        production,
      }),
    media: getMediaService(),
    audit: getAudit(),
    content: {
      legalDrafts: () => generateLegalDrafts(getLegalService()),
      menus: () => createDefaultMenus(getDb(), getAudit()),
      demo: () => createDemoData(demoDeps()),
      kit: async (choice) => {
        // drepturile kitului, doar pentru această acțiune a asistentului
        const subject = {
          ...INSTALLER_SUBJECT,
          permissions: new Set([
            ...INSTALLER_SUBJECT.permissions,
            "settings.write",
            "content.read",
            "content.write",
          ]),
        };
        if (choice) {
          await getKitService().apply(subject, {
            ...choice,
            rewriteHome: true,
            publishHome: true,
            replaceMenu: true,
          });
        } else {
          await getKitService().deactivate(subject);
        }
      },
    },
  });
}

export function installHandlerDeps(): InstallHandlerDeps {
  return {
    wizard: getInstallWizard(),
    appUrl: process.env.APP_URL ?? "",
    clientIp: async (headers) => {
      // fără bază (proxy necunoscut) rămâne doar limita globală
      const proxy = await getSettings()
        .getGroup("auth")
        .catch(() => ({ trustedProxyHops: 0, behindCloudflare: false }));
      return resolveClientIp(headers, proxy);
    },
    smtp: {
      save: (input) => saveSmtpSettings(input, INSTALLER_ACTOR),
      testConnection: () => testSmtpConnection(INSTALLER_ACTOR),
      sendTest: (input) => sendSmtpTest(input, INSTALLER_ACTOR),
    },
  };
}

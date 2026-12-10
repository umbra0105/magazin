import { SeoAuditService } from "@ecom/core";
import { getDb } from "@ecom/db";

/** Auditul SEO intern (Faza 17d): doar citire; permisiunea `marketing.read` se verifică în serviciu. */
export const getSeoAudit = (): SeoAuditService => new SeoAuditService({ db: getDb() });

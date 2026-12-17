/** Starea checklistului în `Setting`, în cheile de sistem `onboarding.*` (fără migrație de schemă). */
import type { z } from "zod";
import type { Prisma, PrismaClient } from "@ecom/db";
import { settingGroups } from "../settings/registry";

type Name = keyof typeof settingGroups.onboarding;

/** Ce îi trebuie stării: citire, scriere și blocarea de tranzacție. */
export type OnboardingStateDb = Pick<PrismaClient, "setting" | "$executeRaw">;

export async function readOnboardingValue<N extends Name>(
  db: Pick<PrismaClient, "setting">,
  name: N,
): Promise<z.output<(typeof settingGroups.onboarding)[N]>> {
  const schema = settingGroups.onboarding[name];
  const row = await db.setting.findUnique({ where: { key: `onboarding.${name}` } });
  return schema.parse(row?.value ?? undefined) as never;
}

/** Ambele valori, într-o singură interogare. */
export async function readOnboardingState(
  db: Pick<PrismaClient, "setting">,
): Promise<{ hidden: boolean; appKeySavedAt: string }> {
  const rows = await db.setting.findMany({
    where: { key: { in: ["onboarding.hidden", "onboarding.appKeySavedAt"] } },
    select: { key: true, value: true },
  });
  const value = (key: string) => rows.find((row) => row.key === key)?.value ?? undefined;
  return {
    hidden: settingGroups.onboarding.hidden.parse(value("onboarding.hidden")),
    appKeySavedAt: settingGroups.onboarding.appKeySavedAt.parse(value("onboarding.appKeySavedAt")),
  };
}

export async function writeOnboardingValue(
  db: Pick<PrismaClient, "setting">,
  name: Name,
  value: unknown,
): Promise<void> {
  const key = `onboarding.${name}`;
  const json = value as Prisma.InputJsonValue;
  await db.setting.upsert({
    where: { key },
    create: { key, group: "onboarding", value: json },
    update: { value: json },
  });
}

/** O singură blocare pentru tot ce scrie starea checklistului; ține până la sfârșitul tranzacției. */
export async function lockOnboarding(db: OnboardingStateDb): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ecom:onboarding'))`;
}

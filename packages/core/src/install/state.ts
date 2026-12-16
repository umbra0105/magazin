/** Starea asistentului în `Setting`, în cheile de sistem `install.*` (fără migrație de schemă). */
import type { z } from "zod";
import type { Prisma } from "@ecom/db";
import { settingGroups } from "../settings/registry";
import type { InstallDb } from "./gate";
import { INSTALL_STEPS, type InstallStep } from "./steps";

type Name = keyof typeof settingGroups.install;

export async function readInstallValue<N extends Name>(
  db: InstallDb,
  name: N,
): Promise<z.output<(typeof settingGroups.install)[N]>> {
  const schema = settingGroups.install[name];
  const row = await db.setting.findUnique({ where: { key: `install.${name}` } });
  return schema.parse(row?.value ?? undefined) as never;
}

export async function writeInstallValue(db: InstallDb, name: Name, value: unknown): Promise<void> {
  const key = `install.${name}`;
  const json = value as Prisma.InputJsonValue;
  await db.setting.upsert({
    where: { key },
    create: { key, group: "install", value: json },
    update: { value: json },
  });
}

/** O singură blocare pentru tot ce scrie starea instalării (pași, finalizare); ține până la sfârșitul tranzacției. */
export async function lockInstall(db: InstallDb): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ecom:install'))`;
}

/** Adaugă pasul în listă (în ordinea pașilor). Se apelează într-o tranzacție: două browsere nu își pierd pașii. */
export async function markInstallStep(db: InstallDb, step: InstallStep): Promise<void> {
  await lockInstall(db);
  const done = new Set<InstallStep>(await readInstallValue(db, "steps"));
  done.add(step);
  await writeInstallValue(
    db,
    "steps",
    INSTALL_STEPS.filter((candidate) => done.has(candidate)),
  );
}

export async function deleteInstallValue(db: InstallDb, name: Name): Promise<void> {
  await db.setting.deleteMany({ where: { key: `install.${name}` } });
}

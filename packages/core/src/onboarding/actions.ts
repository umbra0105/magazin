/**
 * Singurele două scrieri ale checklistului «Primii pași» (Faza 18d): ascunderea listei și confirmarea memento-ului pentru
 * `APP_KEY`. Amândouă sunt ale Owner-ului, idempotente (a doua apăsare nu scrie și nu lasă încă un rând de audit) și
 * scriu starea și auditul în ACEEAȘI tranzacție, sub aceeași blocare: două apăsări simultane dau o singură scriere.
 */
import type { PrismaClient } from "@ecom/db";
import { ForbiddenError } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { OWNER_ROLE_KEY, type PermissionSubject } from "../rbac/can";
import { lockOnboarding, readOnboardingValue, writeOnboardingValue } from "./state";

export type OnboardingTx = Pick<PrismaClient, "setting" | "auditLog" | "$executeRaw">;

export interface OnboardingActionsDeps {
  /** O tranzacție a bazei (în aplicație, `$transaction`; în teste, tranzacția anulată a testului). */
  transaction: <T>(fn: (tx: OnboardingTx) => Promise<T>) => Promise<T>;
  now?: () => Date;
}

type Tx = OnboardingTx;

function assertOwner(subject: PermissionSubject): void {
  if (!subject.roles.includes(OWNER_ROLE_KEY)) throw new ForbiddenError("owner");
}

export function createOnboardingActions(deps: OnboardingActionsDeps) {
  const now = deps.now ?? (() => new Date());

  const inTransaction = <T>(fn: (tx: Tx) => Promise<T>): Promise<T> =>
    deps.transaction(async (tx) => {
      await lockOnboarding(tx);
      return fn(tx);
    });

  const record = (
    tx: Tx,
    subject: PermissionSubject,
    action: string,
    entityId: string,
    after: unknown,
  ) =>
    new AuditService(createPrismaAuditStore(tx)).record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "setting",
      entityId,
      after,
    });

  return {
    /** «Ascunde lista»: doar Owner. `changed: false` dacă era deja ascunsă (nimic scris, nimic în audit). */
    async hide(subject: PermissionSubject): Promise<{ changed: boolean }> {
      assertOwner(subject);
      return inTransaction(async (tx) => {
        if (await readOnboardingValue(tx, "hidden")) return { changed: false };
        await writeOnboardingValue(tx, "hidden", true);
        await record(tx, subject, "onboarding.hide", "onboarding.hidden", { hidden: true });
        return { changed: true };
      });
    },

    /** «Am salvat-o»: doar Owner. Se confirmă o singură dată; momentul rămâne cel dintâi. */
    async confirmAppKeySaved(subject: PermissionSubject): Promise<{ changed: boolean }> {
      assertOwner(subject);
      return inTransaction(async (tx) => {
        if ((await readOnboardingValue(tx, "appKeySavedAt")) !== "") return { changed: false };
        await writeOnboardingValue(tx, "appKeySavedAt", now().toISOString());
        await record(tx, subject, "onboarding.appkey_saved", "onboarding.appKeySavedAt", {
          confirmed: true,
        });
        return { changed: true };
      });
    },
  };
}

export type OnboardingActions = ReturnType<typeof createOnboardingActions>;

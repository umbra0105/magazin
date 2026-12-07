import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@ecom/db";
import { DomainError, ValidationError } from "@ecom/shared";
import { z } from "zod";
import type { CounterStore } from "../auth/counter-store";
import { createOwnerSchema } from "../auth/create-admin";
import { hashPassword } from "../auth/password";
import { inTx } from "../db-tx";
import { OWNER_ROLE_KEY, assertCan, can, type PermissionSubject } from "../rbac/can";
import { DEFAULT_ROLES } from "../rbac/catalog";
import { PermissionService } from "../rbac/permission-service";
import {
  asUserManager,
  auditOf,
  lockStaffAccess,
  type StaffAccessDeps,
  type StaffDb,
} from "./access";
import { StaffError } from "./errors";
import { canGrantRole } from "./rules";

export interface InvitationLimits {
  /** Cât e valabil linkul (`auth.adminInviteHours`). */
  inviteHours: number;
  minPasswordLength: number;
  /** Invitații trimise pe oră, de aceeași persoană și de pe aceeași adresă IP. */
  createMaxPerHour: number;
  /** Încercări de acceptare pe oră, de pe aceeași adresă IP. */
  acceptMaxPerHour: number;
}

export interface InvitationDeps extends StaffAccessDeps {
  counters: Pick<CounterStore, "increment">;
  limits: () => Promise<InvitationLimits>;
  /** Serverul de email e configurat. */
  mailReady: () => Promise<boolean>;
  /** Pune emailul în coadă (niciodată trimis în cerere). `false` = coada nu l-a primit. */
  enqueue: (message: { token: string }) => Promise<boolean>;
}

export interface InvitationRequest {
  /** Adresa IP de încredere a cererii, dacă există. */
  ip: string | null;
}

export interface PendingInvitation {
  id: string;
  email: string;
  roleName: string;
  invitedByName: string;
  expiresAt: Date;
  expired: boolean;
  canManage: boolean;
}

export interface InvitationPreview {
  email: string;
  roleName: string;
  minPasswordLength: number;
}

const WINDOW_SECONDS = 3600;
/** Fără IP de încredere toate cererile cad în același coș, deci limita lui e mai largă. */
const SHARED_BUCKET_FACTOR = 10;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{40,100}$/;

const emailSchema = z
  .string()
  .trim()
  .max(320)
  .pipe(z.email())
  .transform((value) => value.toLowerCase());

const ROLE = {
  id: true,
  key: true,
  name: true,
  permissions: { select: { permission: { select: { key: true } } } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof ROLE }>;

const grantOf = (role: RoleRow) => ({
  key: role.key,
  permissions: role.permissions.map((link) => link.permission.key),
});

const roleName = (role: RoleRow): string =>
  DEFAULT_ROLES.find((definition) => definition.key === role.key)?.name ?? role.name;

const hashOf = (token: string): string => createHash("sha256").update(token).digest("hex");

/** Un singur răspuns pentru orice invitație care nu se poate folosi: nu spune de ce. */
const invalid = () =>
  new DomainError(
    "INVITE_INVALID",
    "Invitația nu mai poate fi folosită. Cere o invitație nouă celui care te-a invitat.",
  );

const refuse = (code: string, message: string) => new DomainError(code, message);

const emailExists = () =>
  refuse(
    "INVITE_EMAIL_EXISTS",
    "Există deja un cont cu acest email. Invitația creează numai conturi noi.",
  );

function assertGrantable(actor: PermissionSubject, role: RoleRow): void {
  if (canGrantRole(actor, grantOf(role))) return;
  throw new StaffError(
    role.key === OWNER_ROLE_KEY ? "STAFF_OWNER_PROTECTED" : "STAFF_ROLE_NOT_GRANTABLE",
  );
}

async function accountExists(db: StaffDb, email: string): Promise<boolean> {
  const rows = await db.$queryRaw<unknown[]>`
    SELECT 1 AS "found" FROM "user" WHERE lower("email") = ${email} LIMIT 1`;
  return rows.length > 0;
}

/** Ce îi trebuie emailului de invitație; `null` dacă invitația nu mai e bună (revocată, folosită, expirată). */
export async function loadInvitationForEmail(
  db: StaffDb,
  token: string,
  now: Date,
): Promise<{ email: string; roleName: string; expiresAt: Date } | null> {
  const row = await db.adminInvitation.findFirst({
    where: { tokenHash: hashOf(token), acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
    select: { emailNormalized: true, expiresAt: true, role: { select: ROLE } },
  });
  if (!row) return null;
  return { email: row.emailNormalized, roleName: roleName(row.role), expiresAt: row.expiresAt };
}

/**
 * Invitațiile pentru conturi NOI de administrare. În bază stă doar hash-ul tokenului; tokenul pleacă o singură dată, în
 * emailul pus în coadă. Un email care are deja cont nu poate fi invitat: altfel invitația ar prelua contul.
 */
export class InvitationService {
  constructor(private readonly deps: InvitationDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  async list(subject: PermissionSubject | null): Promise<PendingInvitation[]> {
    assertCan(subject, "users.manage");
    const now = this.now();
    const rows = await this.deps.db.adminInvitation.findMany({
      where: { acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        emailNormalized: true,
        expiresAt: true,
        role: { select: ROLE },
        invitedBy: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      email: row.emailNormalized,
      roleName: roleName(row.role),
      invitedByName: row.invitedBy.name,
      expiresAt: row.expiresAt,
      expired: row.expiresAt <= now,
      canManage: canGrantRole(subject, grantOf(row.role)),
    }));
  }

  async create(
    subject: PermissionSubject | null,
    input: { email: string; roleId: string },
    from: InvitationRequest,
  ): Promise<{ id: string }> {
    assertCan(subject, "users.manage");
    const limits = await this.deps.limits();
    await this.limitSending(subject.userId, from, limits);
    const email = emailSchema.safeParse(input.email);
    if (!email.success) throw new ValidationError("Adresa de email nu e validă.");
    await this.assertMailReady();

    const token = randomBytes(32).toString("base64url");
    const id = await asUserManager(this.deps, subject, async (tx, actor) => {
      const role = await tx.role.findUnique({ where: { id: input.roleId }, select: ROLE });
      if (!role) throw new StaffError("ROLE_NOT_FOUND");
      assertGrantable(actor, role);
      if (await accountExists(tx, email.data)) throw emailExists();

      const now = this.now();
      const open = { emailNormalized: email.data, acceptedAt: null, revokedAt: null };
      if ((await tx.adminInvitation.count({ where: { ...open, expiresAt: { gt: now } } })) > 0) {
        throw refuse(
          "INVITE_ALREADY_PENDING",
          "Există deja o invitație în așteptare pentru acest email. Folosește «Retrimite».",
        );
      }
      await tx.adminInvitation.updateMany({ where: open, data: { revokedAt: now } });
      const row = await this.insert(tx, actor, email.data, role.id, token, limits.inviteHours);
      await this.record(tx, actor, "user.invite.create", row.id, { role: role.key });
      return row.id;
    });
    await this.send(id, token);
    return { id };
  }

  /** Anulează linkul vechi și trimite altul. */
  async resend(
    subject: PermissionSubject | null,
    invitationId: string,
    from: InvitationRequest,
  ): Promise<{ id: string }> {
    assertCan(subject, "users.manage");
    const limits = await this.deps.limits();
    await this.limitSending(subject.userId, from, limits);
    await this.assertMailReady();

    const token = randomBytes(32).toString("base64url");
    const id = await asUserManager(this.deps, subject, async (tx, actor) => {
      const old = await this.openInvitation(tx, actor, invitationId);
      if (await accountExists(tx, old.emailNormalized)) throw emailExists();
      await tx.adminInvitation.update({
        where: { id: old.id },
        data: { revokedAt: this.now() },
      });
      const row = await this.insert(
        tx,
        actor,
        old.emailNormalized,
        old.role.id,
        token,
        limits.inviteHours,
      );
      await this.record(tx, actor, "user.invite.resend", row.id, {
        role: old.role.key,
        previous: old.id,
      });
      return row.id;
    });
    await this.send(id, token);
    return { id };
  }

  async revoke(subject: PermissionSubject | null, invitationId: string): Promise<void> {
    await asUserManager(this.deps, subject, async (tx, actor) => {
      const row = await this.openInvitation(tx, actor, invitationId);
      await tx.adminInvitation.update({ where: { id: row.id }, data: { revokedAt: this.now() } });
      await this.record(tx, actor, "user.invite.revoke", row.id, { role: row.role.key });
    });
  }

  /** Ce arată pagina de acceptare; `null` pentru orice link care nu se mai poate folosi. */
  async preview(token: string): Promise<InvitationPreview | null> {
    const found = await this.usable(this.deps.db, token);
    if (!found) return null;
    const { minPasswordLength } = await this.deps.limits();
    return { email: found.emailNormalized, roleName: roleName(found.role), minPasswordLength };
  }

  /**
   * Creează contul destinatarului. Emailul vine DOAR din invitație, niciodată din formular. Contul, rolul și marcarea
   * invitației ca folosită se fac în aceeași tranzacție; nu se deschide nicio sesiune.
   */
  async accept(
    token: string,
    input: { name: string; password: string },
    from: InvitationRequest,
  ): Promise<void> {
    const limits = await this.deps.limits();
    await this.limit(
      `staff-accept:ip:${from.ip ?? "comun"}`,
      from.ip ? limits.acceptMaxPerHour : limits.acceptMaxPerHour * SHARED_BUCKET_FACTOR,
    );
    if (!(await this.usable(this.deps.db, token))) throw invalid();

    const parsed = createOwnerSchema(limits.minPasswordLength)
      .pick({ name: true, password: true })
      .safeParse(input);
    if (!parsed.success) {
      // mesajele vin din schemă și nu conțin valorile introduse
      throw new ValidationError(parsed.error.issues.map((issue) => issue.message).join("; "));
    }
    const passwordHash = await hashPassword(parsed.data.password);

    try {
      await inTx(this.deps.db, async (tx) => {
        await lockStaffAccess(tx);
        const found = await this.usable(tx, token);
        if (!found) throw invalid();
        const userId = randomBytes(16).toString("hex");
        await tx.user.create({
          data: {
            id: userId,
            name: parsed.data.name,
            email: found.emailNormalized,
            emailVerified: true,
          },
        });
        await tx.account.create({
          data: {
            id: randomBytes(16).toString("hex"),
            accountId: userId,
            providerId: "credential",
            userId,
            password: passwordHash,
          },
        });
        await tx.userRole.create({ data: { userId, roleId: found.role.id } });
        const now = this.now();
        const { count } = await tx.adminInvitation.updateMany({
          where: { id: found.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
          data: { acceptedAt: now, acceptedUserId: userId },
        });
        if (count !== 1) throw invalid();
        await auditOf(this.deps, tx).record({
          actorId: userId,
          actorLabel: null,
          action: "user.invite.accept",
          entity: "admin_invitation",
          entityId: found.id,
          after: { role: found.role.key },
        });
      });
    } catch (error) {
      // cineva a ocupat emailul chiar acum: contul existent nu se atinge
      if ((error as { code?: string }).code === "P2002") throw invalid();
      throw error;
    }
  }

  // ---------------------------------------------------------------- interne

  /** Invitația se poate folosi doar dacă e deschisă și cel care a trimis-o ar putea-o trimite și acum. */
  private async usable(db: StaffDb, token: string) {
    if (!TOKEN_SHAPE.test(token)) return null;
    const row = await db.adminInvitation.findUnique({
      where: { tokenHash: hashOf(token) },
      select: {
        id: true,
        emailNormalized: true,
        invitedById: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        role: { select: ROLE },
      },
    });
    if (!row || row.acceptedAt || row.revokedAt || row.expiresAt <= this.now()) return null;
    const inviter = await new PermissionService(db).loadSubject(row.invitedById);
    if (!inviter || !can(inviter, "users.manage") || !canGrantRole(inviter, grantOf(row.role))) {
      return null;
    }
    return (await accountExists(db, row.emailNormalized)) ? null : row;
  }

  private async openInvitation(tx: Prisma.TransactionClient, actor: PermissionSubject, id: string) {
    const row = await tx.adminInvitation.findFirst({
      where: { id, acceptedAt: null, revokedAt: null },
      select: { id: true, emailNormalized: true, role: { select: ROLE } },
    });
    if (!row) {
      throw refuse("INVITE_NOT_FOUND", "Invitația nu mai e în așteptare. Reîncarcă pagina.");
    }
    assertGrantable(actor, row.role);
    return row;
  }

  private insert(
    tx: Prisma.TransactionClient,
    actor: PermissionSubject,
    email: string,
    roleId: string,
    token: string,
    hours: number,
  ) {
    const now = this.now();
    return tx.adminInvitation.create({
      data: {
        emailNormalized: email,
        tokenHash: hashOf(token),
        roleId,
        invitedById: actor.userId,
        createdAt: now,
        expiresAt: new Date(now.getTime() + hours * 3_600_000),
      },
      select: { id: true },
    });
  }

  private record(
    tx: Prisma.TransactionClient,
    actor: PermissionSubject,
    action: string,
    invitationId: string,
    after: Record<string, string>,
  ): Promise<void> {
    return auditOf(this.deps, tx).record({
      actorId: actor.userId,
      actorLabel: actor.email,
      action,
      entity: "admin_invitation",
      entityId: invitationId,
      after,
    });
  }

  private async assertMailReady(): Promise<void> {
    if (await this.deps.mailReady()) return;
    throw refuse(
      "INVITE_MAIL_NOT_CONFIGURED",
      "Serverul de email nu e configurat, deci invitația nu poate ajunge. Configurează întâi SMTP.",
    );
  }

  private async send(invitationId: string, token: string): Promise<void> {
    const queued = await this.deps.enqueue({ token }).catch(() => false);
    if (queued) return;
    await this.deps.db.adminInvitation.updateMany({
      where: { id: invitationId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: this.now() },
    });
    throw refuse(
      "INVITE_EMAIL_NOT_QUEUED",
      "Emailul nu a putut fi pus în coadă, deci invitația a fost anulată. Încearcă din nou.",
    );
  }

  private async limitSending(
    actorId: string,
    from: InvitationRequest,
    limits: InvitationLimits,
  ): Promise<void> {
    await this.limit(`staff-invite:actor:${actorId}`, limits.createMaxPerHour);
    if (from.ip) await this.limit(`staff-invite:ip:${from.ip}`, limits.createMaxPerHour);
  }

  private async limit(key: string, max: number): Promise<void> {
    const { count } = await this.deps.counters.increment(key, WINDOW_SECONDS);
    if (count > max) {
      throw refuse("INVITE_RATE_LIMITED", "Prea multe încercări. Reia peste o oră.");
    }
  }
}

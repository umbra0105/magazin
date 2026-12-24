import {
  ForbiddenError,
  UnauthenticatedError,
  isErrorWithCode,
  runWithRequestContext,
} from "@ecom/shared";
import type { PermissionKey } from "./catalog";
import { SENSITIVE_WRITE_PERMISSIONS } from "./sensitive";

/** Rolul care are implicit toate permisiunile, inclusiv cele adăugate în versiuni viitoare. */
export const OWNER_ROLE_KEY = "owner";

/** Utilizatorul curent, așa cum îl văd verificările de acces. */
export interface PermissionSubject {
  userId: string;
  email: string;
  /** Cheile rolurilor (ex. `owner`, `support`). Gol = client obișnuit, fără acces în admin. */
  roles: readonly string[];
  permissions: ReadonlySet<string>;
}

/**
 * Accesul în zona de admin cere permisiunea explicită `admin.access` (Owner o are implicit) și cel
 * puțin un rol. Un rol fără `admin.access` și un client fără roluri nu intră în admin.
 */
export function hasAdminAccess(subject: PermissionSubject | null): subject is PermissionSubject {
  if (subject === null || subject.roles.length === 0) return false;
  return subject.roles.includes(OWNER_ROLE_KEY) || subject.permissions.has("admin.access");
}

/**
 * Permisiuni care se obțin și printr-una mai largă: `products.write` (prețuri, stoc, variante...)
 * include editarea conținutului. Invers NU: `products.content.write` nu dă acces la preț, stoc sau cost.
 */
const IMPLIED_BY: Partial<Record<PermissionKey, readonly PermissionKey[]>> = {
  "products.content.write": ["products.write"],
};

/** Fără `admin.access` nicio altă permisiune nu contează: ea e poarta către toate acțiunile de admin. */
export function can(subject: PermissionSubject | null, permission: PermissionKey): boolean {
  if (!hasAdminAccess(subject)) return false;
  if (subject.roles.includes(OWNER_ROLE_KEY) || subject.permissions.has(permission)) return true;
  return (IMPLIED_BY[permission] ?? []).some((broader) => subject.permissions.has(broader));
}

/** Aruncă `UnauthenticatedError` fără utilizator și `ForbiddenError` fără permisiune. */
export function assertCan(
  subject: PermissionSubject | null,
  permission: PermissionKey,
): asserts subject is PermissionSubject {
  if (!subject) throw new UnauthenticatedError();
  if (!can(subject, permission)) throw new ForbiddenError(permission);
}

/** O încercare refuzată: nu s-a rulat nimic și nu s-a modificat nimic. */
export interface DeniedAttempt {
  /** `null` = neautentificat sau sesiune de admin expirată. */
  subject: PermissionSubject | null;
  permission: PermissionKey;
  reason: "unauthenticated" | "forbidden";
  /** Acțiunea încercată (din metadatele `withPermission`), pentru jurnal. */
  action?: string;
  entity?: string;
}

/** Rulează `run` cu drepturile actorului recitite din bază și cu retragerea lor ținută pe loc (scrierile sensibile). */
export type RightsHold = <T>(
  subject: PermissionSubject,
  permission: PermissionKey,
  run: (fresh: PermissionSubject) => Promise<T>,
) => Promise<T>;

export interface WithPermissionDeps {
  /** Utilizatorul curent din sesiune; `null` dacă nu e autentificat sau sesiunea admin a expirat. */
  getSubject: () => Promise<PermissionSubject | null>;
  /**
   * Apelat la o încercare refuzată (ex. înregistrare în jurnalul de audit ca `denied`). O eroare
   * aici NU înlocuiește refuzul: utilizatorul primește oricum `ForbiddenError`/`UnauthenticatedError`.
   */
  onDenied?: (attempt: DeniedAttempt) => Promise<void> | void;
  /** `requestId`-ul cererii curente; handlerul rulează în contextul lui (apare în jurnal și loguri). */
  getRequestId?: () => Promise<string | null>;
  /** Fără ea (teste), permisiunile sensibile se verifică doar la începutul cererii. Aplicația o dă mereu. */
  holdRights?: RightsHold;
}

/** Ce acțiune reprezintă o funcție împachetată; folosit doar la înregistrarea încercărilor refuzate. */
export interface ActionMeta {
  action: string;
  entity: string;
}

/**
 * Împachetează o server action de admin: verifică permisiunea ÎNAINTE de a rula acțiunea.
 *
 *   const withPermission = createWithPermission({ getSubject, onDenied });
 *   export const saveTax = withPermission("settings.write", async (input, subject) => { ... },
 *     { action: "settings.update", entity: "setting" });
 *
 * Verificarea se face pe server, la fiecare apel; ascunderea unui buton în UI nu o înlocuiește.
 * La refuz, handlerul NU rulează, încercarea e raportată prin `onDenied`, apoi se aruncă eroarea.
 *
 * La permisiunile din `SENSITIVE_WRITE_PERMISSIONS`, drepturile se recitesc din bază prin `holdRights`, iar handlerul
 * primește utilizatorul RECITIT.
 */
export function createWithPermission(deps: WithPermissionDeps) {
  const { getSubject, onDenied, getRequestId, holdRights } = deps;
  return function withPermission<I, O>(
    permission: PermissionKey,
    handler: (input: I, subject: PermissionSubject) => Promise<O>,
    meta?: ActionMeta,
  ): (input: I) => Promise<O> {
    return async (input) => {
      const refuse = async (
        subject: PermissionSubject | null,
        reason: DeniedAttempt["reason"],
      ): Promise<void> => {
        try {
          await onDenied?.({
            subject,
            permission,
            reason,
            ...(meta && { action: meta.action, entity: meta.entity }),
          });
        } catch {
          // jurnalul de refuzuri nu trebuie să schimbe răspunsul
        }
      };
      const run = async (): Promise<O> => {
        const subject = await getSubject();
        const reason = !subject
          ? "unauthenticated"
          : !can(subject, permission)
            ? "forbidden"
            : null;
        if (reason) {
          await refuse(subject, reason);
          throw reason === "unauthenticated"
            ? new UnauthenticatedError()
            : new ForbiddenError(permission);
        }
        assertCan(subject, permission);
        if (!holdRights || !SENSITIVE_WRITE_PERMISSIONS.has(permission)) {
          return handler(input, subject);
        }
        let started = false;
        try {
          return await holdRights(subject, permission, (fresh) => {
            started = true;
            return handler(input, fresh);
          });
        } catch (error) {
          // Refuz la recitire (acțiunea nu a pornit); erorile acțiunii ies neschimbate.
          if (!started && isErrorWithCode(error, "AUTH_FORBIDDEN")) {
            await refuse(subject, "forbidden");
          } else if (!started && isErrorWithCode(error, "AUTH_UNAUTHENTICATED")) {
            await refuse(subject, "unauthenticated");
          }
          throw error;
        }
      };
      const requestId = (await getRequestId?.()) ?? null;
      return requestId ? runWithRequestContext({ requestId }, run) : run();
    };
  };
}

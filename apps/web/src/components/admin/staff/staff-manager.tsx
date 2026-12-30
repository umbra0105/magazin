"use client";

import { useRouter } from "next/navigation";
import { Ellipsis } from "lucide-react";
import { useState, useTransition } from "react";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Input,
  Label,
  RowHeader,
  Select,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
} from "@ecom/ui";
import {
  createInvitation,
  resendInvitation,
  resetUserTwoFactor,
  revokeInvitation,
  revokeUserAccess,
  setUserRoles,
} from "@/app/(admin)/admin/setari/utilizatori/actions";
import type { StaffActionFailure } from "@/lib/staff-action";
import { PhoneSheetControl } from "@/components/admin/phone/phone-sheet-control";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const m = getMessages().admin.staff;
const twoFactor = getMessages().admin.twoFactor.list;

export interface StaffRow {
  userId: string;
  name: string;
  email: string;
  roles: { id: string; name: string }[];
  isSelf: boolean;
  canChangeRoles: boolean;
  canRevoke: boolean;
  twoFactor: boolean;
  canResetTwoFactor: boolean;
}

export interface InvitationRow {
  id: string;
  email: string;
  roleName: string;
  invitedByName: string;
  /** Termenul, deja scris în ora magazinului. */
  expiresLabel: string;
  expired: boolean;
  canManage: boolean;
}

/** Rolurile pe care actorul le poate acorda; restul nu apar. */
export interface GrantableRole {
  id: string;
  name: string;
  description: string;
}

type Result = { ok: true } | StaffActionFailure;

type Open =
  | { kind: "invite" }
  | { kind: "roles"; row: StaffRow }
  | { kind: "revoke"; row: StaffRow }
  | { kind: "reset-two-factor"; row: StaffRow }
  | { kind: "revoke-invitation"; row: InvitationRow };

/** Conturile cu acces la administrare și invitațiile în așteptare. Fiecare scriere e verificată pe server. */
export function StaffManager({
  rows,
  invitations,
  roles,
  inviteHours,
}: {
  rows: readonly StaffRow[];
  invitations: readonly InvitationRow[];
  roles: readonly GrantableRole[];
  inviteHours: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dialogProblem, setDialogProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();

  const show = (next: Open | null) => {
    setDialogProblem(null);
    setOpen(next);
  };

  /** Rulează o acțiune; la reușită închide dialogul și reîncarcă lista, altfel arată motivul unde e atenția. */
  const run = (action: () => Promise<Result>, done: string) => {
    const inDialog = open !== null;
    startTransition(async () => {
      let failure: string | null = null;
      try {
        const result = await action();
        if (!result.ok) failure = result.message ?? m.errors.generic;
      } catch {
        failure = m.errors.generic;
      }
      if (failure === null) {
        setOpen(null);
        setProblem(null);
        setDialogProblem(null);
        setStatus(done);
        router.refresh();
      } else if (inDialog) {
        setDialogProblem(failure);
      } else {
        setProblem(failure);
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <Button onClick={() => show({ kind: "invite" })} data-invite>
          {m.invite.open}
        </Button>
      </div>
      {problem && (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      )}
      <p role="status" aria-live="polite" data-staff-status className="text-body empty:hidden">
        {status}
      </p>

      <Table stacked="rows" aria-label={m.listLabel}>
        <THead>
          <Tr>
            <Th>{m.columns.account}</Th>
            <Th>{m.columns.roles}</Th>
            <Th>{m.columns.actions}</Th>
          </Tr>
        </THead>
        <TBody>
          {rows.map((row) => (
            <Tr key={row.userId} data-staff-row={row.email}>
              <RowHeader>
                <span className="flex flex-col max-md:flex-row max-md:flex-wrap max-md:items-center max-md:gap-x-2">
                  <span className="flex flex-wrap items-center gap-2 font-medium break-words">
                    {row.name}
                    {row.isSelf && <Badge variant="info">{m.you}</Badge>}
                  </span>
                  <span className="text-label font-normal break-all text-ink-secondary max-md:hidden">
                    {row.email}
                  </span>
                  <span
                    className="mt-1 self-start max-md:mt-0 max-md:self-center"
                    data-two-factor={row.twoFactor ? "on" : "off"}
                  >
                    <Badge variant={row.twoFactor ? "success" : "neutral"}>
                      {row.twoFactor ? twoFactor.on : twoFactor.off}
                    </Badge>
                  </span>
                </span>
              </RowHeader>
              <Td data-cell="roles">
                <span className="inline-flex flex-wrap gap-1">
                  {row.roles.map((role) => (
                    <Badge key={role.id} variant="neutral">
                      {role.name}
                    </Badge>
                  ))}
                </span>
              </Td>
              <Td stack="value" className="relative z-10" data-cell="actions">
                {(row.canChangeRoles || row.canResetTwoFactor || row.canRevoke) && (
                  <PhoneSheetControl
                    label={m.actionsFor(row.name)}
                    title={row.name}
                    trigger={<Ellipsis aria-hidden="true" className="size-5" />}
                    closeOnAction
                  >
                    <div className="flex flex-wrap gap-2 max-md:flex-col">
                      {row.canChangeRoles && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => show({ kind: "roles", row })}
                        >
                          {m.roles.open}
                        </Button>
                      )}
                      {row.canResetTwoFactor && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => show({ kind: "reset-two-factor", row })}
                        >
                          {twoFactor.reset}
                        </Button>
                      )}
                      {row.canRevoke && (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => show({ kind: "revoke", row })}
                        >
                          {m.revoke.open}
                        </Button>
                      )}
                    </div>
                  </PhoneSheetControl>
                )}
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>

      <section className="flex flex-col gap-3" aria-labelledby="staff-invitations">
        <h2 id="staff-invitations" className="text-section">
          {m.invitations.title}
        </h2>
        {invitations.length === 0 ? (
          <EmptyState title={m.invitations.empty} />
        ) : (
          <Table stacked="rows" aria-label={m.invitations.title}>
            <THead>
              <Tr>
                <Th>{m.invitations.email}</Th>
                <Th>{m.invitations.role}</Th>
                <Th>{m.invitations.expires}</Th>
                <Th priority="secondary">{m.invitations.by}</Th>
                <Th>{m.columns.actions}</Th>
              </Tr>
            </THead>
            <TBody>
              {invitations.map((row) => (
                <Tr key={row.id} data-invitation-row={row.email}>
                  <RowHeader className="font-medium break-all">{row.email}</RowHeader>
                  <Td>{row.roleName}</Td>
                  <Td stack="badge">
                    {row.expired ? (
                      <Badge variant="warning">{m.invitations.expired}</Badge>
                    ) : (
                      row.expiresLabel
                    )}
                  </Td>
                  <Td priority="secondary">{row.invitedByName}</Td>
                  <Td stack="value" className="relative z-10" data-cell="actions">
                    {row.canManage && (
                      <PhoneSheetControl
                        label={m.actionsFor(row.email)}
                        title={row.email}
                        trigger={<Ellipsis aria-hidden="true" className="size-5" />}
                        closeOnAction
                      >
                        <div className="flex flex-wrap gap-2 max-md:flex-col">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() =>
                              run(() => resendInvitation({ id: row.id }), m.invitations.resent)
                            }
                          >
                            {m.invitations.resend}
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => show({ kind: "revoke-invitation", row })}
                          >
                            {m.invitations.revoke}
                          </Button>
                        </div>
                      </PhoneSheetControl>
                    )}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      {open?.kind === "invite" && (
        <InviteDialog
          roles={roles}
          inviteHours={inviteHours}
          pending={pending}
          problem={dialogProblem}
          onClose={() => show(null)}
          onSubmit={(email, roleId) =>
            run(() => createInvitation({ email, roleId }), m.invite.sent)
          }
        />
      )}
      {open?.kind === "roles" && (
        <RolesDialog
          row={open.row}
          roles={roles}
          pending={pending}
          problem={dialogProblem}
          onClose={() => show(null)}
          onSubmit={(roleIds) =>
            run(() => setUserRoles({ userId: open.row.userId, roleIds }), m.roles.saved)
          }
        />
      )}
      {open?.kind === "revoke" && (
        <ConfirmDialog
          title={m.revoke.title(open.row.name)}
          body={m.revoke.body}
          confirm={m.revoke.confirm}
          pending={pending}
          problem={dialogProblem}
          onClose={() => show(null)}
          onConfirm={() => run(() => revokeUserAccess({ userId: open.row.userId }), m.revoke.done)}
        />
      )}
      {open?.kind === "reset-two-factor" && (
        <ConfirmDialog
          title={twoFactor.resetTitle(open.row.name)}
          body={twoFactor.resetBody}
          confirm={twoFactor.resetConfirm}
          pending={pending}
          problem={dialogProblem}
          onClose={() => show(null)}
          onConfirm={() =>
            run(() => resetUserTwoFactor({ userId: open.row.userId }), twoFactor.resetDone)
          }
        />
      )}
      {open?.kind === "revoke-invitation" && (
        <ConfirmDialog
          title={m.invitations.revokeTitle}
          body={m.invitations.revokeBody(open.row.email)}
          confirm={m.invitations.revokeConfirm}
          pending={pending}
          problem={dialogProblem}
          onClose={() => show(null)}
          onConfirm={() => run(() => revokeInvitation({ id: open.row.id }), m.invitations.revoked)}
        />
      )}
    </div>
  );
}

function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p
      role="alert"
      data-dialog-problem
      className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
    >
      {text}
    </p>
  );
}

function ConfirmDialog({
  title,
  body,
  confirm,
  pending,
  problem,
  onClose,
  onConfirm,
}: {
  title: string;
  body: string;
  confirm: string;
  pending: boolean;
  problem: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={title} closeLabel={m.close} className="max-w-lg">
      <div className="flex flex-col gap-4">
        <p className="text-body">{body}</p>
        <Problem text={problem} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {m.cancel}
          </Button>
          <Button variant="destructive" disabled={pending} onClick={onConfirm} data-confirm>
            {confirm}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function InviteDialog({
  roles,
  inviteHours,
  pending,
  problem,
  onClose,
  onSubmit,
}: {
  roles: readonly GrantableRole[];
  inviteHours: number;
  pending: boolean;
  problem: string | null;
  onClose: () => void;
  onSubmit: (email: string, roleId: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [errors, setErrors] = useState<{ email?: string; role?: string }>({});
  const description = roles.find((role) => role.id === roleId)?.description;

  const submit = () => {
    const found: { email?: string; role?: string } = {};
    if (!/^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/.test(email)) found.email = m.invite.emailInvalid;
    if (roleId === "") found.role = m.invite.roleRequired;
    setErrors(found);
    if (found.email) return document.getElementById("invite-email")?.focus();
    if (found.role) return document.getElementById("invite-role")?.focus();
    onSubmit(email.trim(), roleId);
  };

  return (
    <Dialog open onClose={onClose} title={m.invite.title} closeLabel={m.close} className="max-w-lg">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <UntilActive>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="invite-email">{m.invite.email}</Label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="off"
              maxLength={320}
              {...(errors.email && {
                "aria-invalid": true as const,
                "aria-describedby": "invite-email-error",
              })}
            />
            {errors.email && (
              <p id="invite-email-error" className="text-label text-tone-problem-fg">
                {errors.email}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="invite-role">{m.invite.role}</Label>
            <Select
              id="invite-role"
              value={roleId}
              onChange={(event) => setRoleId(event.target.value)}
              {...(errors.role && { "aria-invalid": true as const })}
              aria-describedby="invite-role-help"
            >
              <option value="">{m.invite.choose}</option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
            <p id="invite-role-help" className="text-label text-ink-secondary">
              {errors.role ? <span className="text-tone-problem-fg">{errors.role} </span> : null}
              {description}
            </p>
          </div>
          <p className="text-body text-ink-secondary">{m.invite.note(inviteHours)}</p>
          <Problem text={problem} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              {m.cancel}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? m.invite.sending : m.invite.send}
            </Button>
          </div>
        </UntilActive>
      </form>
    </Dialog>
  );
}

function RolesDialog({
  row,
  roles,
  pending,
  problem,
  onClose,
  onSubmit,
}: {
  row: StaffRow;
  roles: readonly GrantableRole[];
  pending: boolean;
  problem: string | null;
  onClose: () => void;
  onSubmit: (roleIds: string[]) => void;
}) {
  const [chosen, setChosen] = useState(() => new Set(row.roles.map((role) => role.id)));
  const [missing, setMissing] = useState(false);

  const toggle = (id: string, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={m.roles.title(row.name)}
      closeLabel={m.close}
      className="max-w-lg"
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setMissing(chosen.size === 0);
          // rolurile pe care actorul nu le poate acorda nu apar, dar rămân cum sunt
          if (chosen.size > 0) onSubmit([...chosen]);
        }}
      >
        <UntilActive>
          <fieldset className="flex flex-col gap-3">
            <legend className="sr-only">{m.columns.roles}</legend>
            {roles.map((role) => (
              <label key={role.id} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 size-4 shrink-0"
                  checked={chosen.has(role.id)}
                  onChange={(event) => toggle(role.id, event.target.checked)}
                />
                <span className="flex flex-col">
                  <span className="font-medium">{role.name}</span>
                  <span className="text-label text-ink-secondary">{role.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {missing && (
            <p role="alert" className="text-label text-tone-problem-fg">
              {m.roles.required}
            </p>
          )}
          <Problem text={problem} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              {m.cancel}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? m.roles.saving : m.roles.save}
            </Button>
          </div>
        </UntilActive>
      </form>
    </Dialog>
  );
}

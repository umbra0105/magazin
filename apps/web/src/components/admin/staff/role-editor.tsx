"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Dialog, Input, Label, SaveBar, Textarea, Section } from "@ecom/ui";
import { createRole, deleteRole, updateRole } from "@/app/(admin)/admin/setari/roluri/actions";
import type { PermissionState } from "@/lib/permission-groups";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.roles;

export interface SelectorGroup {
  area: string;
  label: string;
  permissions: { key: string; description: string; state: PermissionState }[];
}

export interface EditedRole {
  /** `null` = rol nou. */
  id: string | null;
  name: string;
  description: string;
  permissions: string[];
  userCount: number;
}

/**
 * Editorul unui rol personalizat. Permisiunile care nu se pot pune sunt dezactivate, cu motivul scris; serverul le
 * refuză oricum.
 */
export function RoleEditor({
  role,
  groups,
  nameMax,
  descriptionMax,
}: {
  role: EditedRole;
  groups: readonly SelectorGroup[];
  nameMax: number;
  descriptionMax: number;
}) {
  const router = useRouter();
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description);
  const [chosen, setChosen] = useState(() => new Set(role.permissions));
  const [dirty, setDirty] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [pending, startTransition] = useTransition();

  const touch = () => {
    setDirty(true);
    setStatus(null);
  };

  const toggle = (key: string, on: boolean) => {
    touch();
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const save = () => {
    const empty = name.trim() === "";
    setNameError(empty);
    setProblem(null);
    if (empty) return document.getElementById("role-name")?.focus();
    const fields = { name, description, permissions: [...chosen] };
    startTransition(async () => {
      try {
        const result = role.id
          ? await updateRole({ id: role.id, ...fields })
          : await createRole(fields);
        if (!result.ok) return setProblem(result.message ?? m.errors.generic);
        setDirty(false);
        setStatus(m.editor.saved);
        if (role.id) router.refresh();
        else router.push(`/admin/setari/roluri/${result.id}`);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const remove = () => {
    startTransition(async () => {
      try {
        const result = await deleteRole({ id: role.id ?? "" });
        if (result.ok) return router.push("/admin/setari/roluri");
        setProblem(result.message ?? m.errors.generic);
      } catch {
        setProblem(m.errors.generic);
      }
      setRemoving(false);
    });
  };

  return (
    <>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <UntilActive>
          <div className="flex max-w-xl flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="role-name">{m.editor.name}</Label>
              <Input
                id="role-name"
                value={name}
                maxLength={nameMax}
                autoComplete="off"
                onChange={(event) => {
                  touch();
                  setName(event.target.value);
                }}
                {...(nameError && {
                  "aria-invalid": true as const,
                  "aria-describedby": "role-name-error",
                })}
              />
              {nameError && (
                <p id="role-name-error" className="text-label text-tone-problem-fg">
                  {m.editor.nameRequired}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="role-description">{m.editor.description}</Label>
              <Textarea
                id="role-description"
                value={description}
                maxLength={descriptionMax}
                onChange={(event) => {
                  touch();
                  setDescription(event.target.value);
                }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-6">
            {groups.map((group) => (
              <Section
                collapsible
                key={group.area}
                id={`role-area-${group.area}`}
                title={group.label}
                summary={`${
                  group.permissions.filter(
                    (permission) => permission.state === "always" || chosen.has(permission.key),
                  ).length
                }/${group.permissions.length}`}
              >
                <fieldset className="flex flex-col gap-2">
                  <legend className="sr-only">{group.label}</legend>
                  <div className="grid gap-x-6 gap-y-1 md:grid-cols-2">
                    {group.permissions.map((permission) => {
                      const locked = permission.state !== "free";
                      const reason =
                        permission.state === "free" ? null : m.reasons[permission.state];
                      const reasonId = `reason-${permission.key}`;
                      return (
                        <label
                          key={permission.key}
                          data-permission={permission.key}
                          className="flex items-start gap-2 py-1 pointer-coarse:min-h-11"
                        >
                          <input
                            type="checkbox"
                            className="mt-1 size-4 shrink-0"
                            checked={permission.state === "always" || chosen.has(permission.key)}
                            disabled={locked}
                            onChange={(event) => toggle(permission.key, event.target.checked)}
                            {...(reason && { "aria-describedby": reasonId })}
                          />
                          <span className="flex flex-col">
                            <span className={locked ? "text-ink-secondary" : undefined}>
                              {permission.description}
                            </span>
                            {reason && (
                              <span id={reasonId} className="text-label text-ink-secondary">
                                {reason}
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              </Section>
            ))}
          </div>

          {role.id && (
            <div className="flex flex-col items-start gap-1.5">
              <Button
                variant="destructive"
                disabled={pending || role.userCount > 0}
                onClick={() => setRemoving(true)}
                data-delete-role
                {...(role.userCount > 0 && { "aria-describedby": "role-in-use" })}
              >
                {m.editor.remove}
              </Button>
              {role.userCount > 0 && (
                <p id="role-in-use" className="text-label text-ink-secondary">
                  {m.editor.inUse(role.userCount)}
                </p>
              )}
            </div>
          )}

          <SaveBar
            pending={pending}
            canSave
            dirty={dirty}
            status={status}
            problem={problem}
            labels={{
              save: m.editor.save,
              saving: m.editor.saving,
              unsavedMark: m.editor.unsaved,
            }}
          />
        </UntilActive>
      </form>

      {removing && (
        <Dialog
          open
          onClose={() => setRemoving(false)}
          title={m.editor.removeTitle(role.name)}
          closeLabel={m.close}
          className="max-w-lg"
        >
          <div className="flex flex-col gap-4">
            <p className="text-body">{m.editor.removeBody}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setRemoving(false)}>
                {m.cancel}
              </Button>
              <Button variant="destructive" disabled={pending} onClick={remove} data-confirm>
                {m.editor.removeConfirm}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

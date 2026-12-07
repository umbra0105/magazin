"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withPermission } from "@/lib/session";
import { staffFailure } from "@/lib/staff-action";
import { getRoleService } from "@/lib/staff-admin";

/** Acțiunile ecranului «Roluri». Permisiunea și regulile se verifică și în serviciul din `@ecom/core`. */
const PATH = "/admin/setari/roluri";
const id = z.string().min(1).max(64);
const role = z.object({
  name: z.string().max(200),
  description: z.string().max(1000),
  permissions: z.array(z.string().max(80)).max(500),
});

export const createRole = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const created = await getRoleService().createRole(subject, role.parse(input));
      revalidatePath(PATH);
      return { ok: true as const, id: created.id };
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "role.create", entity: "role" },
);

export const updateRole = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = role.extend({ id }).parse(input);
      await getRoleService().updateRole(subject, parsed.id, parsed);
      revalidatePath(PATH);
      return { ok: true as const, id: parsed.id };
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "role.update", entity: "role" },
);

export const deleteRole = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = z.object({ id }).parse(input);
      await getRoleService().deleteRole(subject, parsed.id);
      revalidatePath(PATH);
      return { ok: true as const };
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "role.delete", entity: "role" },
);

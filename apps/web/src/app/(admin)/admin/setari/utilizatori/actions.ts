"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withPermission } from "@/lib/session";
import { getInvitationService, getStaffService, requestIp } from "@/lib/staff-admin";
import { staffFailure } from "@/lib/staff-action";

/**
 * Acțiunile ecranului «Utilizatori». `withPermission` cere `users.manage` și înregistrează refuzul; serviciile din
 * `@ecom/core` verifică din nou permisiunea și regulile anti-escaladare și scriu în audit.
 */
const PATH = "/admin/setari/utilizatori";
const id = z.string().min(1).max(64);

const done = () => {
  revalidatePath(PATH);
  return { ok: true as const };
};

export const setUserRoles = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = z.object({ userId: id, roleIds: z.array(id).max(20) }).parse(input);
      await getStaffService().setRoles(subject, parsed.userId, parsed.roleIds);
      return done();
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "user.role.assign", entity: "user" },
);

export const revokeUserAccess = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = z.object({ userId: id }).parse(input);
      await getStaffService().revokeAccess(subject, parsed.userId);
      return done();
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "user.access.revoke", entity: "user" },
);

export const resetUserTwoFactor = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = z.object({ userId: id }).parse(input);
      await getStaffService().resetTwoFactor(subject, parsed.userId);
      return done();
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "auth.two_factor.reset", entity: "user" },
);

export const createInvitation = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = z.object({ email: z.string().max(320), roleId: id }).parse(input);
      await getInvitationService().create(subject, parsed, { ip: await requestIp() });
      return done();
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "user.invite.create", entity: "admin_invitation" },
);

export const resendInvitation = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = z.object({ id }).parse(input);
      await getInvitationService().resend(subject, parsed.id, { ip: await requestIp() });
      return done();
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "user.invite.resend", entity: "admin_invitation" },
);

export const revokeInvitation = withPermission(
  "users.manage",
  async (input: unknown, subject) => {
    try {
      const parsed = z.object({ id }).parse(input);
      await getInvitationService().revoke(subject, parsed.id);
      return done();
    } catch (error) {
      return staffFailure(error);
    }
  },
  { action: "user.invite.revoke", entity: "admin_invitation" },
);

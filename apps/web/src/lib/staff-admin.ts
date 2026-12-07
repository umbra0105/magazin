import { headers } from "next/headers";
import {
  InvitationService,
  RoleService,
  StaffService,
  createRedisSecondaryStorage,
  resolveClientIp,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { queueAdminInvite } from "./email";
import { currentMailer } from "./email-admin";
import { getCounterStore, getRedis, getSettings } from "./services";

/**
 * Serviciile conturilor de administrare. Se construiesc la fiecare folosire (nu se țin pe proces): n-au stare proprie,
 * iar o copie păstrată ar aduce erori cu altă clasă decât cea a acțiunii care le prinde.
 */
export const getStaffService = (): StaffService =>
  new StaffService({ db: getDb(), sessions: createRedisSecondaryStorage(getRedis()) });

export const getRoleService = (): RoleService => new RoleService({ db: getDb() });

export const getInvitationService = (): InvitationService =>
  new InvitationService({
    db: getDb(),
    counters: getCounterStore(),
    limits: async () => {
      const auth = await getSettings().getGroup("auth");
      return {
        inviteHours: auth.adminInviteHours,
        minPasswordLength: auth.minPasswordLength,
        createMaxPerHour: auth.adminInviteMaxPerHour,
        acceptMaxPerHour: auth.adminInviteAcceptMaxPerHour,
      };
    },
    mailReady: async () => (await currentMailer()) !== null,
    enqueue: ({ token }) => queueAdminInvite(token),
  });

/** Adresa IP de încredere a cererii curente, pentru limitele de cereri. */
export async function requestIp(): Promise<string | null> {
  return resolveClientIp(await headers(), await getSettings().get("auth.trustedProxyHops"));
}

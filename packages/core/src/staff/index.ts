export { asUserManager, lockStaffAccess, type StaffAccessDeps, type StaffDb } from "./access";
export { StaffError, type StaffErrorCode } from "./errors";
export {
  InvitationService,
  loadInvitationForEmail,
  type InvitationDeps,
  type InvitationLimits,
  type InvitationPreview,
  type InvitationRequest,
  type PendingInvitation,
} from "./invitation-service";
export {
  ROLE_DESCRIPTION_MAX,
  ROLE_NAME_MAX,
  RoleService,
  type RoleInput,
  type RoleView,
} from "./role-service";
export {
  canGrantRole,
  customRolePermissions,
  holdsPermission,
  isCustomRolePermission,
  ownerOnlyPermissions,
  roleChangeRefusal,
  type RoleChangeRefusal,
  type RoleGrant,
} from "./rules";
export { StaffService, type StaffDeps, type StaffMember, type StaffRole } from "./staff-service";

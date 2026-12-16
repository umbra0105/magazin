/** O cerință a instalării, fără text: mesajele sunt în interfață. `fail` blochează pasul următor. */
export interface Requirement {
  id: RequirementId;
  level: "ok" | "warn" | "fail";
  detail?: Record<string, string | number>;
}

export type RequirementId =
  | "node"
  | "database"
  | "extensions"
  | "migrations"
  | "redis"
  | "storage"
  | "appKey"
  | "appUrl"
  | "trustedProxy";

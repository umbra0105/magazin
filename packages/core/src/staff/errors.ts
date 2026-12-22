import { DomainError } from "@ecom/shared";

export type StaffErrorCode =
  | "STAFF_NOT_FOUND"
  | "STAFF_SELF_CHANGE"
  | "STAFF_OWNER_PROTECTED"
  | "STAFF_ROLE_NOT_GRANTABLE"
  | "STAFF_LAST_OWNER"
  | "STAFF_TWO_FACTOR_SELF"
  | "STAFF_TWO_FACTOR_NOT_ACTIVE"
  | "STAFF_SESSIONS_UNAVAILABLE"
  | "ROLE_NOT_FOUND"
  | "ROLE_SYSTEM"
  | "ROLE_NAME_TAKEN"
  | "ROLE_IN_USE"
  | "ROLE_HELD_BY_ACTOR"
  | "ROLE_PERMISSION_NOT_ALLOWED"
  | "ROLE_PERMISSION_NOT_HELD";

/** Mesajele nu conțin niciodată nume, emailuri sau alte date ale persoanelor. */
const MESSAGES: Record<StaffErrorCode, string> = {
  STAFF_NOT_FOUND: "Contul nu există sau nu are acces la administrare.",
  STAFF_SELF_CHANGE: "Nu îți poți modifica propriile roluri. Cere altui administrator.",
  STAFF_OWNER_PROTECTED: "Doar un Owner poate acorda rolul Owner sau modifica un cont Owner.",
  STAFF_ROLE_NOT_GRANTABLE: "Nu poți acorda sau scoate un rol cu drepturi pe care nu le ai.",
  STAFF_LAST_OWNER: "Magazinul trebuie să aibă cel puțin un Owner.",
  STAFF_TWO_FACTOR_SELF:
    "Pentru contul tău, dezactivează autentificarea în doi pași din «Contul meu».",
  STAFF_TWO_FACTOR_NOT_ACTIVE: "Contul nu are autentificarea în doi pași activă.",
  STAFF_SESSIONS_UNAVAILABLE:
    "Sesiunile contului nu au putut fi închise, deci nu s-a schimbat nimic. Încearcă din nou.",
  ROLE_NOT_FOUND: "Rolul nu există.",
  ROLE_SYSTEM: "Rolurile de sistem nu se pot modifica sau șterge.",
  ROLE_NAME_TAKEN: "Există deja un rol cu acest nume.",
  ROLE_IN_USE: "Rolul e atribuit sau are invitații în așteptare. Scoate-l întâi de la conturi.",
  ROLE_HELD_BY_ACTOR: "Nu poți modifica un rol pe care îl ai tu.",
  ROLE_PERMISSION_NOT_ALLOWED: "Un rol personalizat nu poate avea această permisiune.",
  ROLE_PERMISSION_NOT_HELD: "Nu poți lucra cu o permisiune pe care nu o ai.",
};

export class StaffError extends DomainError {
  declare readonly code: StaffErrorCode;
  constructor(code: StaffErrorCode) {
    super(code, MESSAGES[code]);
  }
}

/**
 * Constantele recenziilor stau în `@ecom/shared` (fără dependențe), ca și componentele din browser să le poată importa fără să tragă
 * după ele tot nucleul (baza de date, Redis). Aici doar se re-exportă, pentru codul de server.
 */
export * from "@ecom/shared/review-constants";

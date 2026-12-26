/**
 * Un număr de telefon plauzibil: cifre, spații și semnele obișnuite, cu cel puțin 6 cifre. Nu verifică dacă există; doar
 * oprește greșelile evidente dintr-un formular care cere telefonul ca să poată suna înapoi.
 */
const ALLOWED = /^\+?[\d\s()./-]+$/;

export const isPhoneNumber = (value: string): boolean =>
  ALLOWED.test(value) && value.replace(/\D/g, "").length >= 6;

import { afterEach, describe, expect, it } from "vitest";
import { CONTACT_LIMITS } from "@ecom/core";
import { setPublishedTexts } from "@/messages/editable/text-store";
import { CONTACT_MAX, contactFieldErrors } from "./contact-errors";

const values = { name: "Ion", email: "ion@exemplu.test", phone: "", subject: "", message: "Salut" };

/** Serverul trimite doar numele câmpurilor greșite; textul fiecăruia vine din registru. */
describe("erorile formularului de contact", () => {
  afterEach(() => setPublishedTexts({}));

  it("lungimile sunt cele din nucleu", () => {
    const { name, email, phone, subject, message } = CONTACT_LIMITS;
    expect(CONTACT_MAX).toEqual({ name, email, phone, subject, message });
  });

  it("fiecare câmp primește textul schimbat de magazin", () => {
    setPublishedTexts({
      "storefront.contact.errors.name": "Cum te cheamă?",
      "storefront.contact.errors.consent": "Bifează, te rog.",
    });
    expect(contactFieldErrors(["name", "consent"], values)).toEqual({
      name: "Cum te cheamă?",
      consent: "Bifează, te rog.",
    });
  });

  it("un câmp prea lung, și unul opțional: textul cu limita lui", () => {
    setPublishedTexts({ "storefront.contact.errors.tooLong": "Maximum {maxim} semne." });
    const long = { ...values, subject: "x".repeat(201), name: "x".repeat(121) };
    expect(contactFieldErrors(["name", "subject", "phone"], long)).toEqual({
      name: "Maximum 120 semne.",
      subject: "Maximum 200 semne.",
      phone: "Maximum 40 semne.",
    });
  });

  it("un nume de câmp necunoscut nu dă nicio eroare", () => {
    expect(contactFieldErrors(["token"], values)).toEqual({});
  });
});

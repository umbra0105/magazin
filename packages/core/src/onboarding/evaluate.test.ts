import { describe, expect, it, vi } from "vitest";
import type { FeatureKey } from "../features/registry";
import type { PermissionSubject } from "../rbac/can";
import {
  evaluateOnboarding,
  type CompanyFacts,
  type OnboardingDeps,
  type OnboardingReaders,
  type OnboardingView,
} from "./evaluate";
import { ONBOARDING_STEPS, type OnboardingStepDefinition, type OnboardingStepId } from "./steps";

/** Date de firmă valide și complete (inventate, nu ale unei firme reale). */
const FULL_COMPANY: CompanyFacts = {
  legalName: "Firma de Probă SRL",
  vatId: "RO12345678",
  tradeRegisterNo: "J00/000/2000",
  isVatPayer: true,
  phone: "0700000000",
  email: "contact@proba.example",
  address: {
    street: "Strada Probei 1",
    city: "Orașul Probei",
    county: "Județul Probei",
    postalCode: "000000",
    country: "RO",
  },
  iban: "",
  bankName: "",
  pickupHours: "",
  contactHours: "",
  contactRetentionDays: 365,
  anpcUrl: "",
  salUrl: "",
  odrUrl: "",
};

/** Cititoare care întorc starea «totul făcut», cu contoare de apeluri. */
function readers(overrides: Partial<OnboardingReaders> = {}): OnboardingReaders {
  return {
    company: vi.fn(async () => FULL_COMPANY),
    logo: vi.fn(async () => true),
    smtp: vi.fn(async () => ({ configured: true, testSent: true })),
    legalPublished: vi.fn(async () => ["terms", "privacy"]),
    activeProducts: vi.fn(async () => 3),
    demoData: vi.fn(async () => true),
    activeShipping: vi.fn(async () => true),
    cardProvider: vi.fn(async () => true),
    invoicing: vi.fn(async () => true),
    proxyHops: vi.fn(async () => 1),
    adminCount: vi.fn(async () => 2),
    state: vi.fn(async () => ({ hidden: false, appKeySavedAt: "2026-12-01T10:00:00.000Z" })),
    ...overrides,
  };
}

const ALL = new Set<FeatureKey>();
const isEnabled = async (feature: FeatureKey): Promise<boolean> => !ALL.has(feature);

function deps(r: OnboardingReaders, extra: Partial<OnboardingDeps> = {}): OnboardingDeps {
  return { readers: r, isEnabled, production: true, ...extra };
}

const PERMISSIONS = [
  "settings.read",
  "settings.write",
  "email.configure",
  "legal.read",
  "products.read",
  "products.write",
  "payments.configure",
  "invoices.configure",
  "settings.security.write",
  "users.manage",
] as const;

const owner: PermissionSubject = {
  userId: "u-owner",
  email: "owner@test.invalid",
  roles: ["owner"],
  permissions: new Set(),
};

function staff(...permissions: string[]): PermissionSubject {
  return {
    userId: "u-staff",
    email: "staff@test.invalid",
    roles: ["admin"],
    permissions: new Set(["admin.access", ...permissions]),
  };
}

const allPermissions = staff(...PERMISSIONS);

const statusOf = (view: OnboardingView, id: OnboardingStepId) =>
  view.steps.find((step) => step.id === id)?.status;

/** Fiecare pas: cititoarele care îl fac «de făcut», și permisiunea ecranului-țintă. */
const TODO: Record<OnboardingStepId, Partial<OnboardingReaders>> = {
  company: { company: async () => ({ ...FULL_COMPANY, vatId: "" }) },
  logo: { logo: async () => false },
  email: { smtp: async () => ({ configured: true, testSent: false }) },
  legal: { legalPublished: async () => ["terms"] },
  products: { activeProducts: async () => 0 },
  demo: { demoData: async () => true },
  shipping: { activeShipping: async () => false },
  payments: { cardProvider: async () => false },
  invoicing: { invoicing: async () => false },
  security: { proxyHops: async () => 0 },
  appKey: { state: async () => ({ hidden: false, appKeySavedAt: "" }) },
  invite: { adminCount: async () => 1 },
};

/** Pașii care se pot face «gata» din cititoare (demo e «gata» doar prin dispariție, vezi mai jos). */
const DONE_STEPS = ONBOARDING_STEPS.filter((step) => step.id !== "demo");

describe("pașii checklistului «Primii pași»", () => {
  it("lista pașilor e cea din plan, în ordine, și doar «Plăți», «Invitații» sunt opționale", () => {
    expect(ONBOARDING_STEPS.map((step) => step.id)).toEqual([
      "company",
      "logo",
      "email",
      "legal",
      "products",
      "demo",
      "shipping",
      "payments",
      "invoicing",
      "security",
      "appKey",
      "invite",
    ]);
    expect(ONBOARDING_STEPS.filter((step) => !step.required).map((step) => step.id)).toEqual([
      "payments",
      "invite",
    ]);
  });

  it.each(DONE_STEPS.map((step) => [step.id]))(
    "«%s» e făcut când starea reală o spune",
    async (id) => {
      const view = await evaluateOnboarding(owner, deps(readers()));
      expect(statusOf(view, id)).toBe("done");
    },
  );

  it.each(ONBOARDING_STEPS.map((step) => [step.id]))(
    "«%s» e de făcut când starea reală o spune",
    async (id) => {
      const view = await evaluateOnboarding(owner, deps(readers(TODO[id])));
      expect(statusOf(view, id)).toBe("todo");
    },
  );

  it.each(ONBOARDING_STEPS.map((step) => [step.id]))(
    "«%s»: o eroare la citire dă «nu se poate verifica», fără să strice restul",
    async (id) => {
      const boom = async () => {
        throw new Error("citire picată: parola=secret123");
      };
      const failing: Record<OnboardingStepId, Partial<OnboardingReaders>> = {
        company: { company: boom },
        logo: { logo: boom },
        email: { smtp: boom },
        legal: { legalPublished: boom },
        products: { activeProducts: boom },
        demo: { demoData: boom },
        shipping: { activeShipping: boom },
        payments: { cardProvider: boom },
        invoicing: { invoicing: boom },
        security: { proxyHops: boom },
        appKey: { state: boom },
        invite: { adminCount: boom },
      };
      const view = await evaluateOnboarding(owner, deps(readers(failing[id])));
      const own = view.steps.find((step) => step.id === id);
      expect(own?.status).toBe("unknown");
      expect(JSON.stringify(view)).not.toContain("secret123");
      for (const other of ONBOARDING_STEPS) {
        // `demo` e «de făcut» în cititoarele de bază (există date demo), nu «făcut»
        if (other.id === id || other.id === "demo") continue;
        expect(view.steps.find((step) => step.id === other.id)?.status).toBe("done");
      }
    },
  );

  it("datele demo: pasul apare doar cât există datele, și atunci e de făcut", async () => {
    const withDemo = await evaluateOnboarding(owner, deps(readers({ demoData: async () => true })));
    expect(statusOf(withDemo, "demo")).toBe("todo");
    const without = await evaluateOnboarding(owner, deps(readers({ demoData: async () => false })));
    expect(without.steps.some((step) => step.id === "demo")).toBe(false);
  });

  it("pasul «securitate» refolosește avertismentul de proxy: 0 în producție = de făcut; în dezvoltare nu", async () => {
    const prod = await evaluateOnboarding(
      owner,
      deps(readers({ proxyHops: async () => 0 }), { production: true }),
    );
    expect(statusOf(prod, "security")).toBe("todo");
    const dev = await evaluateOnboarding(
      owner,
      deps(readers({ proxyHops: async () => 0 }), { production: false }),
    );
    expect(statusOf(dev, "security")).toBe("done");
  });
});

describe("permisiuni: un pas nu apare și nu scurge nimic fără permisiunea ecranului-țintă", () => {
  const NEEDS: Array<[OnboardingStepId, string]> = [
    ["company", "settings.read"],
    ["logo", "settings.read"],
    ["email", "email.configure"],
    ["legal", "legal.read"],
    ["products", "products.read"],
    ["demo", "products.write"],
    ["shipping", "settings.read"],
    ["payments", "payments.configure"],
    ["invoicing", "invoices.configure"],
    ["security", "settings.security.write"],
    ["invite", "users.manage"],
  ];

  it.each(NEEDS)("«%s» cere «%s»", async (id, permission) => {
    const without = staff(...PERMISSIONS.filter((p) => p !== permission));
    const r = readers();
    const view = await evaluateOnboarding(without, deps(r));
    expect(view.steps.some((step) => step.id === id)).toBe(false);
    // citirile pasului nici nu se pornesc: nimic nu se întoarce, nimic nu se calculează
    const calls: Record<string, Array<keyof OnboardingReaders>> = {
      company: ["company"],
      logo: ["logo"],
      email: ["smtp"],
      legal: ["legalPublished"],
      products: ["activeProducts"],
      demo: ["demoData"],
      shipping: ["activeShipping"],
      payments: ["cardProvider"],
      invoicing: ["invoicing"],
      security: ["proxyHops"],
      invite: ["adminCount"],
    };
    // «settings.read» deschide trei pași: lipsa lui scoate toate trei
    const shared = permission === "settings.read" ? ["company", "logo", "shipping"] : [id];
    for (const step of shared) {
      for (const reader of calls[step] ?? []) {
        // `proxyHops` etc. nu au voie să fie chemate pentru un pas ascuns
        expect(r[reader], `${step}:${reader}`).not.toHaveBeenCalled();
      }
    }
  });

  it("memento-ul pentru APP_KEY e doar pentru Owner", async () => {
    const forStaff = await evaluateOnboarding(allPermissions, deps(readers()));
    expect(forStaff.steps.some((step) => step.id === "appKey")).toBe(false);
    expect(forStaff.isOwner).toBe(false);
    const forOwner = await evaluateOnboarding(owner, deps(readers()));
    expect(forOwner.steps.some((step) => step.id === "appKey")).toBe(true);
    expect(forOwner.isOwner).toBe(true);
  });

  it("un cont fără `admin.access` și un cont fără roluri nu văd nimic", async () => {
    const none: PermissionSubject = {
      userId: "c",
      email: "c@test.invalid",
      roles: [],
      permissions: new Set(PERMISSIONS),
    };
    const r = readers();
    const view = await evaluateOnboarding(none, deps(r));
    expect(view).toEqual({ show: false, steps: [], isOwner: false });
    for (const fn of Object.values(r)) expect(fn).not.toHaveBeenCalled();
  });

  it("cu funcționalitatea oprită, pasul nu apare și nu se citește (flag)", async () => {
    const definitions: readonly OnboardingStepDefinition[] = [
      { id: "company", access: "settings.read", required: true },
      { id: "logo", access: "settings.read", feature: "blog", required: true },
    ];
    const r = readers();
    const view = await evaluateOnboarding(
      allPermissions,
      deps(r, { definitions, isEnabled: async (feature) => feature !== "blog" }),
    );
    expect(view.steps.map((step) => step.id)).toEqual(["company"]);
    expect(r.logo).not.toHaveBeenCalled();
    const on = await evaluateOnboarding(allPermissions, deps(readers(), { definitions }));
    expect(on.steps.map((step) => step.id)).toEqual(["company", "logo"]);
  });
});

describe("când apare cardul", () => {
  it("apare cât un pas obligatoriu vizibil e de făcut", async () => {
    const view = await evaluateOnboarding(owner, deps(readers(TODO.logo)));
    expect(view.show).toBe(true);
  });

  it("dispare singur când toți pașii obligatorii sunt făcuți; cei opționali nu îl țin", async () => {
    const view = await evaluateOnboarding(
      owner,
      deps(
        readers({
          demoData: async () => false,
          cardProvider: async () => false,
          adminCount: async () => 1,
        }),
      ),
    );
    expect(statusOf(view, "payments")).toBe("todo");
    expect(statusOf(view, "invite")).toBe("todo");
    expect(view.show).toBe(false);
  });

  it("datele demo rămase țin cardul (pasul «Șterge datele demo» e obligatoriu)", async () => {
    const view = await evaluateOnboarding(owner, deps(readers()));
    expect(statusOf(view, "demo")).toBe("todo");
    expect(view.show).toBe(true);
  });

  it("un pas obligatoriu care nu se poate verifica ține cardul", async () => {
    const view = await evaluateOnboarding(
      owner,
      deps(
        readers({
          demoData: async () => false,
          logo: async () => {
            throw new Error("nu merge");
          },
        }),
      ),
    );
    expect(statusOf(view, "logo")).toBe("unknown");
    expect(view.show).toBe(true);
  });

  it("se calculează doar pe pașii pe care îi vede utilizatorul (nu scurge un pas ascuns)", async () => {
    // lipsește logo-ul (pas cu «settings.read»), dar utilizatorul vede doar «Utilizatori»
    const limited = staff("users.manage");
    const view = await evaluateOnboarding(
      limited,
      deps(readers({ logo: async () => false, demoData: async () => false })),
    );
    expect(view.steps.map((step) => step.id)).toEqual(["invite"]);
    expect(view.show).toBe(false);
  });

  it("fără niciun pas vizibil, cardul nu apare", async () => {
    const view = await evaluateOnboarding(staff("media.read"), deps(readers()));
    expect(view).toEqual({ show: false, steps: [], isOwner: false });
  });

  it("ascuns de Owner: nu apare și nu se mai citește nimic în afară de stare", async () => {
    const r = readers({ state: async () => ({ hidden: true, appKeySavedAt: "" }) });
    const view = await evaluateOnboarding(owner, deps(r));
    expect(view).toEqual({ show: false, steps: [], isOwner: true });
    for (const [name, fn] of Object.entries(r)) {
      if (name !== "state") expect(fn, name).not.toHaveBeenCalled();
    }
  });
});

describe("paritatea cu «Datele firmei» (aceeași validare, nu una a checklistului)", () => {
  const CASES: Array<[string, Partial<CompanyFacts>, boolean]> = [
    ["complet și valid", {}, true],
    ["fără CUI", { vatId: "" }, false],
    ["CUI cu caractere interzise", { vatId: "RO-123 45!" }, false],
    ["fără denumire", { legalName: "" }, false],
    ["fără adresă", { address: { ...FULL_COMPANY.address, street: "" } }, false],
    ["fără oraș", { address: { ...FULL_COMPANY.address, city: "" } }, false],
    ["fără județ", { address: { ...FULL_COMPANY.address, county: "" } }, false],
    ["cod de țară greșit", { address: { ...FULL_COMPANY.address, country: "ROM" } }, false],
    ["fără email", { email: "" }, false],
    ["email greșit", { email: "nu-este-email" }, false],
    ["fără telefon", { phone: "" }, false],
    ["IBAN greșit", { iban: "12" }, false],
    ["IBAN valid ca formă", { iban: "RO00TEST0000000000000000" }, true],
    ["adresa ANPC fără https", { anpcUrl: "http://exemplu.invalid" }, false],
    ["adresa ANPC cu https", { anpcUrl: "https://exemplu.invalid" }, true],
  ];

  it.each(CASES)("%s", async (_name, change, expected) => {
    const company = { ...FULL_COMPANY, ...change };
    const view = await evaluateOnboarding(owner, deps(readers({ company: async () => company })));
    expect(statusOf(view, "company")).toBe(expected ? "done" : "todo");
  });
});

describe("nimic secret în rezultat", () => {
  it("rezultatul conține doar pași, stări și semne, nu valori din cititoare", async () => {
    const company = { ...FULL_COMPANY, iban: "RO00SECRETIBAN0000000000", phone: "0799999999" };
    const view = await evaluateOnboarding(owner, deps(readers({ company: async () => company })));
    const text = JSON.stringify(view);
    for (const value of ["SECRETIBAN", "0799999999", FULL_COMPANY.legalName, FULL_COMPANY.vatId]) {
      expect(text).not.toContain(value);
    }
    for (const step of view.steps) {
      expect(Object.keys(step).sort()).toEqual(["id", "required", "status"]);
    }
    expect(Object.keys(view).sort()).toEqual(["isOwner", "show", "steps"]);
  });
});

describe("citirea e ieftină", () => {
  it("fiecare cititor e chemat cel mult o dată pe încărcare, în paralel", async () => {
    const r = readers();
    await evaluateOnboarding(owner, deps(r));
    for (const [name, fn] of Object.entries(r)) {
      expect((fn as ReturnType<typeof vi.fn>).mock.calls.length, name).toBeLessThanOrEqual(1);
    }
  });
});

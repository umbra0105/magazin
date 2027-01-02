import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PHASE_MODES,
  branchOf,
  isValidPhaseId,
  modeOf,
  tagsOf,
} from "../../scripts/autonom/phases";
import { approvalsGuardProblems, isPhaseBranch } from "../../scripts/autonom/approvals-guard";

/** Tabelul din docs/20 §3, scris a doua oară aici: o modificare accidentală a modurilor pică testul. */
const MODE_A = [
  "17b",
  "17c",
  "17d",
  "18d",
  "redesign-final",
  "redesign-finisaje",
  "15d",
  "11",
  "12",
  "14",
  "16a",
  "16b",
  "16c",
  "20a",
  "20b",
  "poarta-draft",
  "ci-joburi",
  "ci-e2e-paralel",
  "e2e-curatare-comenzi",
  "storno-total",
  "prisma-join-tema",
  "ridicare-incasare",
  "card-adauga-in-cos",
  "ci-instalare-browser",
  "ci-memorie",
  "curieri",
  "corectie-19",
  "actualizare-next",
  "ci-limita-integrare",
  "woot",
  "reparatii",
  "alerta-copie",
  "ghid-instalare",
  "verificare-completa",
  "reparatii-2",
  "despre-pachet",
  "functii-optionale",
  "lucrari",
  "tema-piatra-apa",
  "admin-temelie",
  "admin-panou-comenzi",
  "admin-ecrane",
  "editor-pagini",
  "editor-magazin",
  "corectie-texte",
  "finisaje-a",
  "finisaje-b",
  "finisaje-c",
  "finisaje-d",
  "finisaje-e",
  "exemplu-neutru",
  "neutru-oferte",
  "copii-si-email",
  "proba-vps",
  "reparatii-proba",
];
const MODE_B = [
  "8",
  "9",
  "10",
  "13",
  "14b",
  "14c",
  "15",
  "15b",
  "15c",
  "16d",
  "utilizatori-roluri",
  "17a",
  "18a",
  "18c",
  "19",
  "20c",
  "oblio",
  "cerinte-legale",
];
const MODE_C = ["6", "7", "18b", "21", "22"];

describe("modurile fazelor (docs/20 §3)", () => {
  it("fiecare fază din tabel are modul ei", () => {
    for (const phase of MODE_A) expect(modeOf(phase), phase).toBe("A");
    for (const phase of MODE_B) expect(modeOf(phase), phase).toBe("B");
    for (const phase of MODE_C) expect(modeOf(phase), phase).toBe("C");
  });

  it("nu există alte faze decât cele din tabel", () => {
    expect(Object.keys(PHASE_MODES).sort()).toEqual([...MODE_A, ...MODE_B, ...MODE_C].sort());
  });

  it("o fază necunoscută nu are mod (poarta o refuză, nu o tratează ca A)", () => {
    expect(modeOf("99")).toBeNull();
    expect(modeOf("")).toBeNull();
    expect(modeOf("redesign-altceva")).toBeNull();
  });
});

describe("nume de ramură și de etichete", () => {
  it("fazele numerotate: ramura faza-N, etichetele pre-faza-N și faza-N-completa", () => {
    expect(branchOf("9")).toBe("faza-9");
    expect(branchOf("15b")).toBe("faza-15b");
    expect(tagsOf("9")).toEqual({ pre: "pre-faza-9", done: "faza-9-completa" });
    expect(tagsOf("15b")).toEqual({ pre: "pre-faza-15b", done: "faza-15b-completa" });
  });

  it("redesignul: ramura redesign-final (nu faza-redesign-final), etichetele cu numele fazei", () => {
    expect(branchOf("redesign-final")).toBe("redesign-final");
    expect(tagsOf("redesign-final")).toEqual({
      pre: "pre-faza-redesign-final",
      done: "faza-redesign-final-completa",
    });
  });
});

describe("identificatorul fazei (intră în comenzi git și gh)", () => {
  it("acceptă doar litere mici, cifre, cratimă și punct, începând cu literă sau cifră", () => {
    for (const ok of ["9", "15b", "redesign-final", "3b-2"])
      expect(isValidPhaseId(ok), ok).toBe(true);
    for (const bad of [
      "",
      "-9",
      "--force",
      "9 ",
      "9;rm",
      "faza 9",
      "Faza9",
      "a/b",
      "..",
      "9\n",
      "x".repeat(40),
    ]) {
      expect(isValidPhaseId(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("faza redesign-finisaje", () => {
  it("modul A; ramura redesign-finisaje, etichetele cu numele fazei", () => {
    expect(modeOf("redesign-finisaje")).toBe("A");
    expect(branchOf("redesign-finisaje")).toBe("redesign-finisaje");
    expect(tagsOf("redesign-finisaje")).toEqual({
      pre: "pre-faza-redesign-finisaje",
      done: "faza-redesign-finisaje-completa",
    });
  });
});

describe("faza 6 (design system și layout, modul C)", () => {
  it("modul C; ramura faza-6, etichetele pre-faza-6 și faza-6-completa", () => {
    expect(modeOf("6")).toBe("C");
    expect(branchOf("6")).toBe("faza-6");
    expect(tagsOf("6")).toEqual({ pre: "pre-faza-6", done: "faza-6-completa" });
    expect(isValidPhaseId("6")).toBe(true);
  });
});

describe("faza 15d (mini-fază, modul A)", () => {
  it("modul A; ramura faza-15d, etichetele pre-faza-15d și faza-15d-completa", () => {
    expect(modeOf("15d")).toBe("A");
    expect(branchOf("15d")).toBe("faza-15d");
    expect(tagsOf("15d")).toEqual({ pre: "pre-faza-15d", done: "faza-15d-completa" });
    expect(isValidPhaseId("15d")).toBe(true);
  });
});

describe("faza ci-joburi (mini-fază, modul A)", () => {
  it("modul A; ramura faza-ci-joburi, etichetele pre-faza-ci-joburi și faza-ci-joburi-completa", () => {
    expect(modeOf("ci-joburi")).toBe("A");
    expect(branchOf("ci-joburi")).toBe("faza-ci-joburi");
    expect(tagsOf("ci-joburi")).toEqual({
      pre: "pre-faza-ci-joburi",
      done: "faza-ci-joburi-completa",
    });
    expect(isValidPhaseId("ci-joburi")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("ci-joburi");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza ci-e2e-paralel (mini-fază, modul A)", () => {
  it("modul A; ramura faza-ci-e2e-paralel, etichetele pre-faza-ci-e2e-paralel și faza-ci-e2e-paralel-completa", () => {
    expect(modeOf("ci-e2e-paralel")).toBe("A");
    expect(branchOf("ci-e2e-paralel")).toBe("faza-ci-e2e-paralel");
    expect(tagsOf("ci-e2e-paralel")).toEqual({
      pre: "pre-faza-ci-e2e-paralel",
      done: "faza-ci-e2e-paralel-completa",
    });
    expect(isValidPhaseId("ci-e2e-paralel")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("ci-e2e-paralel");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza e2e-curatare-comenzi (mini-fază, modul A)", () => {
  it("modul A; ramura faza-e2e-curatare-comenzi, etichetele pre-faza-e2e-curatare-comenzi și faza-e2e-curatare-comenzi-completa", () => {
    expect(modeOf("e2e-curatare-comenzi")).toBe("A");
    expect(branchOf("e2e-curatare-comenzi")).toBe("faza-e2e-curatare-comenzi");
    expect(tagsOf("e2e-curatare-comenzi")).toEqual({
      pre: "pre-faza-e2e-curatare-comenzi",
      done: "faza-e2e-curatare-comenzi-completa",
    });
    expect(isValidPhaseId("e2e-curatare-comenzi")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("e2e-curatare-comenzi");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 14c (checkout pentru produse digitale, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-14c, etichetele pre-faza-14c și faza-14c-completa", () => {
    expect(modeOf("14c")).toBe("B");
    expect(branchOf("14c")).toBe("faza-14c");
    expect(tagsOf("14c")).toEqual({ pre: "pre-faza-14c", done: "faza-14c-completa" });
    expect(isValidPhaseId("14c")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    expect(isPhaseBranch(branchOf("14c"))).toBe(true);
    const problems = approvalsGuardProblems({
      branch: branchOf("14c"),
      baseAvailable: true,
      ci: false,
      touchingCommits: ["def5678"],
    });
    expect(problems).toHaveLength(1);
  });
});

describe("faza 15c (vouchere cadou, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-15c, etichetele pre-faza-15c și faza-15c-completa", () => {
    expect(modeOf("15c")).toBe("B");
    expect(branchOf("15c")).toBe("faza-15c");
    expect(tagsOf("15c")).toEqual({ pre: "pre-faza-15c", done: "faza-15c-completa" });
    expect(isValidPhaseId("15c")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    expect(isPhaseBranch(branchOf("15c"))).toBe(true);
    const problems = approvalsGuardProblems({
      branch: branchOf("15c"),
      baseAvailable: true,
      ci: false,
      touchingCommits: ["def5678"],
    });
    expect(problems).toHaveLength(1);
  });
});

describe("faza storno-total (mini-fază, modul A)", () => {
  it("modul A; ramura faza-storno-total, etichetele pre-faza-storno-total și faza-storno-total-completa", () => {
    expect(modeOf("storno-total")).toBe("A");
    expect(branchOf("storno-total")).toBe("faza-storno-total");
    expect(tagsOf("storno-total")).toEqual({
      pre: "pre-faza-storno-total",
      done: "faza-storno-total-completa",
    });
    expect(isValidPhaseId("storno-total")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("storno-total");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza ridicare-incasare (mini-fază, modul A)", () => {
  it("modul A; ramura faza-ridicare-incasare, etichetele pre-faza-ridicare-incasare și faza-ridicare-incasare-completa", () => {
    expect(modeOf("ridicare-incasare")).toBe("A");
    expect(branchOf("ridicare-incasare")).toBe("faza-ridicare-incasare");
    expect(tagsOf("ridicare-incasare")).toEqual({
      pre: "pre-faza-ridicare-incasare",
      done: "faza-ridicare-incasare-completa",
    });
    expect(isValidPhaseId("ridicare-incasare")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("ridicare-incasare");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza poarta-draft (mini-fază, modul A)", () => {
  it("modul A; ramura faza-poarta-draft, etichetele pre-faza-poarta-draft și faza-poarta-draft-completa", () => {
    expect(modeOf("poarta-draft")).toBe("A");
    expect(branchOf("poarta-draft")).toBe("faza-poarta-draft");
    expect(tagsOf("poarta-draft")).toEqual({
      pre: "pre-faza-poarta-draft",
      done: "faza-poarta-draft-completa",
    });
    expect(isValidPhaseId("poarta-draft")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("poarta-draft");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza card-adauga-in-cos (mini-fază, modul A)", () => {
  it("modul A; ramura faza-card-adauga-in-cos, etichetele pre-faza-card-adauga-in-cos și faza-card-adauga-in-cos-completa", () => {
    expect(modeOf("card-adauga-in-cos")).toBe("A");
    expect(branchOf("card-adauga-in-cos")).toBe("faza-card-adauga-in-cos");
    expect(tagsOf("card-adauga-in-cos")).toEqual({
      pre: "pre-faza-card-adauga-in-cos",
      done: "faza-card-adauga-in-cos-completa",
    });
    expect(isValidPhaseId("card-adauga-in-cos")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("card-adauga-in-cos");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza ci-instalare-browser (mini-fază, modul A)", () => {
  it("modul A; ramura faza-ci-instalare-browser, etichetele pre-faza-ci-instalare-browser și faza-ci-instalare-browser-completa", () => {
    expect(modeOf("ci-instalare-browser")).toBe("A");
    expect(branchOf("ci-instalare-browser")).toBe("faza-ci-instalare-browser");
    expect(tagsOf("ci-instalare-browser")).toEqual({
      pre: "pre-faza-ci-instalare-browser",
      done: "faza-ci-instalare-browser-completa",
    });
    expect(isValidPhaseId("ci-instalare-browser")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("ci-instalare-browser");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza ci-memorie (mini-fază, modul A)", () => {
  it("modul A; ramura faza-ci-memorie, etichetele pre-faza-ci-memorie și faza-ci-memorie-completa", () => {
    expect(modeOf("ci-memorie")).toBe("A");
    expect(branchOf("ci-memorie")).toBe("faza-ci-memorie");
    expect(tagsOf("ci-memorie")).toEqual({
      pre: "pre-faza-ci-memorie",
      done: "faza-ci-memorie-completa",
    });
    expect(isValidPhaseId("ci-memorie")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("ci-memorie");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza curieri (mini-fază, modul A)", () => {
  it("modul A; ramura faza-curieri, etichetele pre-faza-curieri și faza-curieri-completa", () => {
    expect(modeOf("curieri")).toBe("A");
    expect(branchOf("curieri")).toBe("faza-curieri");
    expect(tagsOf("curieri")).toEqual({
      pre: "pre-faza-curieri",
      done: "faza-curieri-completa",
    });
    expect(isValidPhaseId("curieri")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("curieri");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 16a (pagini, homepage din blocuri și meniuri, modul A)", () => {
  it("modul A; ramura faza-16a, etichetele pre-faza-16a și faza-16a-completa", () => {
    expect(modeOf("16a")).toBe("A");
    expect(branchOf("16a")).toBe("faza-16a");
    expect(tagsOf("16a")).toEqual({ pre: "pre-faza-16a", done: "faza-16a-completa" });
    expect(isValidPhaseId("16a")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("16a");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 16b (editorul vizual de pagini, modul A)", () => {
  it("modul A; ramura faza-16b, etichetele pre-faza-16b și faza-16b-completa", () => {
    expect(modeOf("16b")).toBe("A");
    expect(branchOf("16b")).toBe("faza-16b");
    expect(tagsOf("16b")).toEqual({ pre: "pre-faza-16b", done: "faza-16b-completa" });
    expect(isValidPhaseId("16b")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("16b");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 16c (blog, FAQ, bannere, colecții și contact, modul A)", () => {
  it("modul A; ramura faza-16c, etichetele pre-faza-16c și faza-16c-completa", () => {
    expect(modeOf("16c")).toBe("A");
    expect(branchOf("16c")).toBe("faza-16c");
    expect(tagsOf("16c")).toEqual({ pre: "pre-faza-16c", done: "faza-16c-completa" });
    expect(isValidPhaseId("16c")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("16c");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 16 întreagă nu se mai execută (spartă în 16a–16d și mini-faza de utilizatori, 2026-12-02)", () => {
  it("nu are mod: poarta o refuză", () => {
    expect(modeOf("16")).toBeNull();
  });
});

describe("faza 16d (pagini legale cu versiuni, cookie-uri și consimțământ, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-16d, etichetele pre-faza-16d și faza-16d-completa", () => {
    expect(modeOf("16d")).toBe("B");
    expect(branchOf("16d")).toBe("faza-16d");
    expect(tagsOf("16d")).toEqual({ pre: "pre-faza-16d", done: "faza-16d-completa" });
    expect(isValidPhaseId("16d")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("16d");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza utilizatori-roluri (mini-fază: conturile de administrare și rolurile, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-utilizatori-roluri, etichetele pre-faza-utilizatori-roluri și faza-utilizatori-roluri-completa", () => {
    expect(modeOf("utilizatori-roluri")).toBe("B");
    expect(branchOf("utilizatori-roluri")).toBe("faza-utilizatori-roluri");
    expect(tagsOf("utilizatori-roluri")).toEqual({
      pre: "pre-faza-utilizatori-roluri",
      done: "faza-utilizatori-roluri-completa",
    });
    expect(isValidPhaseId("utilizatori-roluri")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("utilizatori-roluri");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 17 întreagă nu se mai execută (spartă în 17a–17d, 2026-12-07)", () => {
  it("nu are mod: poarta o refuză", () => {
    expect(modeOf("17")).toBeNull();
  });
});

describe("faza 17a (cupoane de reducere, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-17a, etichetele pre-faza-17a și faza-17a-completa", () => {
    expect(modeOf("17a")).toBe("B");
    expect(branchOf("17a")).toBe("faza-17a");
    expect(tagsOf("17a")).toEqual({ pre: "pre-faza-17a", done: "faza-17a-completa" });
    expect(isValidPhaseId("17a")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("17a");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 17b (recenzii de produs, modul A)", () => {
  it("modul A (fără aprobare la îmbinare); ramura faza-17b, etichetele pre-faza-17b și faza-17b-completa", () => {
    expect(modeOf("17b")).toBe("A");
    expect(branchOf("17b")).toBe("faza-17b");
    expect(tagsOf("17b")).toEqual({ pre: "pre-faza-17b", done: "faza-17b-completa" });
    expect(isValidPhaseId("17b")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("17b");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 17c (newsletter și coș abandonat, modul A)", () => {
  it("modul A (fără aprobare la îmbinare); ramura faza-17c, etichetele pre-faza-17c și faza-17c-completa", () => {
    expect(modeOf("17c")).toBe("A");
    expect(branchOf("17c")).toBe("faza-17c");
    expect(tagsOf("17c")).toEqual({ pre: "pre-faza-17c", done: "faza-17c-completa" });
    expect(isValidPhaseId("17c")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("17c");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 17d (SEO și marketing, modul A)", () => {
  it("modul A (fără aprobare la îmbinare); ramura faza-17d, etichetele pre-faza-17d și faza-17d-completa", () => {
    expect(modeOf("17d")).toBe("A");
    expect(branchOf("17d")).toBe("faza-17d");
    expect(tagsOf("17d")).toEqual({ pre: "pre-faza-17d", done: "faza-17d-completa" });
    expect(isValidPhaseId("17d")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("17d");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 18 întreagă nu se mai execută (spartă în 18a–18d, 2026-12-14)", () => {
  it("nu are mod: poarta o refuză", () => {
    expect(modeOf("18")).toBeNull();
  });
});

describe("faza 18a (securitate: antete, proxy de încredere, ecran și permisiune, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-18a, etichetele pre-faza-18a și faza-18a-completa", () => {
    expect(modeOf("18a")).toBe("B");
    expect(branchOf("18a")).toBe("faza-18a");
    expect(tagsOf("18a")).toEqual({ pre: "pre-faza-18a", done: "faza-18a-completa" });
    expect(isValidPhaseId("18a")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("18a");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 18b (pachetul de producție Docker, modul C)", () => {
  it("modul C (punct de control și aprobare); ramura faza-18b, etichetele pre-faza-18b și faza-18b-completa", () => {
    expect(modeOf("18b")).toBe("C");
    expect(branchOf("18b")).toBe("faza-18b");
    expect(tagsOf("18b")).toEqual({ pre: "pre-faza-18b", done: "faza-18b-completa" });
    expect(isValidPhaseId("18b")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("18b");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 18c (asistentul /install, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-18c, etichetele pre-faza-18c și faza-18c-completa", () => {
    expect(modeOf("18c")).toBe("B");
    expect(branchOf("18c")).toBe("faza-18c");
    expect(tagsOf("18c")).toEqual({ pre: "pre-faza-18c", done: "faza-18c-completa" });
    expect(isValidPhaseId("18c")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("18c");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 18d (checklist de primi pași, audit de neutralitate și verificarea CSV, modul A)", () => {
  it("modul A (fără aprobare la îmbinare); ramura faza-18d, etichetele pre-faza-18d și faza-18d-completa", () => {
    expect(modeOf("18d")).toBe("A");
    expect(branchOf("18d")).toBe("faza-18d");
    expect(tagsOf("18d")).toEqual({ pre: "pre-faza-18d", done: "faza-18d-completa" });
    expect(isValidPhaseId("18d")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("18d");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza 19 (extensii și actualizări, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-19, etichetele pre-faza-19 și faza-19-completa", () => {
    expect(modeOf("19")).toBe("B");
    expect(branchOf("19")).toBe("faza-19");
    expect(tagsOf("19")).toEqual({ pre: "pre-faza-19", done: "faza-19-completa" });
    expect(isValidPhaseId("19")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("19");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("faza corectie-19 (mini-fază de corecție, modul A)", () => {
  it("modul A; ramura faza-corectie-19, etichetele pre-faza-corectie-19 și faza-corectie-19-completa", () => {
    expect(modeOf("corectie-19")).toBe("A");
    expect(branchOf("corectie-19")).toBe("faza-corectie-19");
    expect(tagsOf("corectie-19")).toEqual({
      pre: "pre-faza-corectie-19",
      done: "faza-corectie-19-completa",
    });
    expect(isValidPhaseId("corectie-19")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("corectie-19");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("fazele 20a și 20b (Faza 20 împărțită, modul A)", () => {
  it.each(["20a", "20b"])(
    "%s: modul A; ramura faza-%s, etichetele pre-faza-%s și faza-%s-completa",
    (phase) => {
      expect(modeOf(phase)).toBe("A");
      expect(branchOf(phase)).toBe(`faza-${phase}`);
      expect(tagsOf(phase)).toEqual({
        pre: `pre-faza-${phase}`,
        done: `faza-${phase}-completa`,
      });
      expect(isValidPhaseId(phase)).toBe(true);
    },
  );

  it("«20» întreagă nu mai e înregistrată (20c are blocul ei, în modul B)", () => {
    expect(modeOf("20")).toBeNull();
  });

  it("garda de aprobări le tratează ramurile ca pe ramuri de fază (nu au voie să atingă AUTONOM-APROBARI.md)", () => {
    for (const phase of ["20a", "20b"]) {
      const branch = branchOf(phase);
      expect(isPhaseBranch(branch)).toBe(true);
      const problems = approvalsGuardProblems({
        branch,
        baseAvailable: true,
        ci: false,
        touchingCommits: ["abc1234"],
      });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("abc1234");
    }
  });
});

describe("faza 20c (2FA pentru administratori, jurnalul de audit și panoul de cozi, modul B)", () => {
  it("modul B (aprobarea utilizatorului); ramura faza-20c, etichetele pre-faza-20c și faza-20c-completa", () => {
    expect(modeOf("20c")).toBe("B");
    expect(branchOf("20c")).toBe("faza-20c");
    expect(tagsOf("20c")).toEqual({ pre: "pre-faza-20c", done: "faza-20c-completa" });
    expect(isValidPhaseId("20c")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("20c");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("docs/20 §3: rândul fazei 20b", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split("\n")
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`20b`")[1]?.split("`20c`")[0] ?? "";

  it("descrie poarta mini-fazei: după confirmări, fără linie de aprobare", () => {
    expect(entry).toContain("«am verificat, continuă» și «CI e verde»");
    expect(entry).toContain("fără linie în `docs/AUTONOM-APROBARI.md`");
  });

  it.each([
    "🛑 S1",
    "migrare",
    "o permisiune nouă",
    "`pnpm-lock.yaml`",
    "`.github/workflows/`",
    "strategiei de cache",
    "Cross-Origin",
    "prețuri, coș, stoc, checkout, comenzi, plăți, facturare, livrare, vouchere sau cupoane",
    "fără `reports.financial`",
    "o comandă duplicată",
    "`ecom`",
    "date personale sau reale",
    "intermitent",
  ])("lista 🛑 S1 numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza actualizare-next (actualizarea de securitate a lui next, modul A)", () => {
  it("modul A; ramura faza-actualizare-next, etichetele pre-faza-actualizare-next și faza-actualizare-next-completa", () => {
    expect(modeOf("actualizare-next")).toBe("A");
    expect(branchOf("actualizare-next")).toBe("faza-actualizare-next");
    expect(tagsOf("actualizare-next")).toEqual({
      pre: "pre-faza-actualizare-next",
      done: "faza-actualizare-next-completa",
    });
    expect(isValidPhaseId("actualizare-next")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("actualizare-next");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("docs/20 §3: rândul mini-fazei actualizare-next", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split("\n")
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`actualizare-next` (")[1] ?? "";

  it("descrie poarta mini-fazei: după confirmări, fără linie de aprobare", () => {
    expect(entry).toContain("«am verificat, continuă» și «CI e verde»");
    expect(entry).toContain("fără linie în `docs/AUTONOM-APROBARI.md`");
  });

  it("numește ținta: next 15.5.31, doar el și ce aduce aceeași versiune", () => {
    expect(entry).toContain("15.5.31");
    expect(entry).toContain("`next`");
  });

  it.each([
    "🛑 S1",
    "orice migrație, schemă, constrângere sau trigger",
    "o permisiune nouă",
    "orice alt pachet care își schimbă versiunea în lockfile",
    "o versiune de `next` alta decât 15.5.31",
    "`.github/workflows/`",
    "`docs/AUTONOM-APROBARI.md` sau `audit_log` atinse",
    "politicii de conținut a paginilor din cache",
    "plăți, stoc, coș, checkout, prețuri, facturare, livrare, vouchere sau cupoane",
    "un test de checkout, de antete sau de proxy modificat ca să treacă",
    "un aviz de securitate nou, grav",
    "o comandă către `ecom`",
    "date personale sau reale",
    "un test intermitent în zona fazei",
  ])("lista 🛑 S1 numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza ci-limita-integrare (limita jobului CI integration, modul A)", () => {
  it("modul A; ramura faza-ci-limita-integrare, etichetele pre-faza-ci-limita-integrare și faza-ci-limita-integrare-completa", () => {
    expect(modeOf("ci-limita-integrare")).toBe("A");
    expect(branchOf("ci-limita-integrare")).toBe("faza-ci-limita-integrare");
    expect(tagsOf("ci-limita-integrare")).toEqual({
      pre: "pre-faza-ci-limita-integrare",
      done: "faza-ci-limita-integrare-completa",
    });
    expect(isValidPhaseId("ci-limita-integrare")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("ci-limita-integrare");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("docs/20 §3: rândul mini-fazei ci-limita-integrare", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split("\n")
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`ci-limita-integrare` (")[1] ?? "";

  it("descrie poarta mini-fazei: după confirmări, fără linie de aprobare", () => {
    expect(entry).toContain("«am verificat, continuă» și «CI e verde»");
    expect(entry).toContain("fără linie în `docs/AUTONOM-APROBARI.md`");
  });

  it("numește ținta: doar jobul `integration`, de la 15 la 25 de minute", () => {
    expect(entry).toContain("`integration`");
    expect(entry).toContain("de la 15 la 25 de minute");
  });

  it.each([
    "🛑 S1",
    "orice altă linie modificată în `.github/workflows/`",
    "a jobului `check`",
    "a ce rulează testele",
    "`continue-on-error` sau reîncercare",
    "o acțiune sau o dependență nouă",
    "în codul aplicației, în schemă, în migrații",
    "`pnpm-lock.yaml`",
    "un test existent slăbit",
    "`docs/AUTONOM-APROBARI.md` sau `audit_log` atinse",
    "un test intermitent ascuns cu reîncercări",
  ])("lista 🛑 S1 numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("faza 21 (împachetare și distribuție, modul C)", () => {
  it("modul C (punct de control și aprobare); ramura faza-21, etichetele pre-faza-21 și faza-21-completa", () => {
    expect(modeOf("21")).toBe("C");
    expect(branchOf("21")).toBe("faza-21");
    expect(tagsOf("21")).toEqual({ pre: "pre-faza-21", done: "faza-21-completa" });
    expect(isValidPhaseId("21")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("21");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("mini-faza woot (wootPRO singurul curier integrat, modul A)", () => {
  it("modul A; ramura faza-woot, etichetele pre-faza-woot și faza-woot-completa", () => {
    expect(modeOf("woot")).toBe("A");
    expect(branchOf("woot")).toBe("faza-woot");
    expect(tagsOf("woot")).toEqual({ pre: "pre-faza-woot", done: "faza-woot-completa" });
    expect(isValidPhaseId("woot")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("woot");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("docs/20 §3: rândul mini-fazei woot", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split("\n")
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`woot` (")[1] ?? "";

  it("descrie poarta mini-fazei: după confirmări, fără linie de aprobare", () => {
    expect(entry).toContain("«am verificat, continuă» și «CI e verde»");
    expect(entry).toContain("fără linie în `docs/AUTONOM-APROBARI.md`");
  });

  it("numește scopul: Sameday direct scos, wootPRO rămâne", () => {
    expect(entry).toContain("Sameday direct");
    expect(entry).toContain("wootPRO");
  });

  it.each([
    "🛑 S1",
    "o migrație sau o modificare de schemă",
    "o dependență nouă",
    "`.github/` atins",
    "`docs/AUTONOM-APROBARI.md` sau `audit_log` atinse",
    "al prețurilor, al transportului sau al rambursului în afara scoaterii Sameday",
    "un test existent slăbit",
    "o cheie reală cerută",
  ])("lista 🛑 S1 numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza oblio (Oblio în locul SmartBill, modul B)", () => {
  it("modul B (poartă umană); ramura faza-oblio, etichetele pre-faza-oblio și faza-oblio-completa", () => {
    expect(modeOf("oblio")).toBe("B");
    expect(branchOf("oblio")).toBe("faza-oblio");
    expect(tagsOf("oblio")).toEqual({ pre: "pre-faza-oblio", done: "faza-oblio-completa" });
    expect(isValidPhaseId("oblio")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("oblio");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });

  it("apare în rândul modului B din docs/20 §3", () => {
    const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
      .split("\n")
      .find((line) => line.startsWith("| **B — autonom cu poartă umană**"));
    expect(row).toContain("`oblio` (Oblio în locul SmartBill");
  });
});

describe("mini-faza reparatii (reparațiile Fazei 22, modul A)", () => {
  it("modul A; ramura faza-reparatii, etichetele pre-faza-reparatii și faza-reparatii-completa", () => {
    expect(modeOf("reparatii")).toBe("A");
    expect(branchOf("reparatii")).toBe("faza-reparatii");
    expect(tagsOf("reparatii")).toEqual({
      pre: "pre-faza-reparatii",
      done: "faza-reparatii-completa",
    });
    expect(isValidPhaseId("reparatii")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază (nu are voie să atingă AUTONOM-APROBARI.md)", () => {
    const branch = branchOf("reparatii");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("abc1234");
  });
});

describe("docs/20 §3: rândul mini-fazei reparatii", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split("\n")
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`reparatii` (")[1] ?? "";

  it("descrie poarta mini-fazei: după confirmările date dinainte, fără linie de aprobare", () => {
    expect(entry).toContain("«am verificat, continuă» și «CI e verde»");
    expect(entry).toContain("fără linie în `docs/AUTONOM-APROBARI.md`");
  });

  it.each([
    "🛑 S1",
    "slăbirea unei apărări existente",
    "secrete în loguri",
    "o migrare în afara celor aditive aprobate",
    "`.github/`",
    "`docs/AUTONOM-APROBARI.md` sau `audit_log`",
    "o dependență nouă",
    "o comandă către `ecom`",
    "un test intermitent în zona fazei",
  ])("lista 🛑 S1 numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza alerta-copie (avertisment la copia zilnică, modul A)", () => {
  it("modul A; ramura faza-alerta-copie, etichetele pre-faza-alerta-copie și faza-alerta-copie-completa", () => {
    expect(modeOf("alerta-copie")).toBe("A");
    expect(branchOf("alerta-copie")).toBe("faza-alerta-copie");
    expect(tagsOf("alerta-copie")).toEqual({
      pre: "pre-faza-alerta-copie",
      done: "faza-alerta-copie-completa",
    });
    expect(isValidPhaseId("alerta-copie")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază", () => {
    const branch = branchOf("alerta-copie");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
  });
});

describe("docs/20 §3: rândul mini-fazei alerta-copie", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`alerta-copie` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑 S1",
    "o dependență nouă",
    "o migrare care șterge sau modifică date",
    "drepturile utilizatorului de bază al aplicației lărgite",
    "o copie bună ștearsă",
    "secrete în loguri, emailuri sau repo",
    "o comandă către `ecom`",
    "un test intermitent în zona fazei",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza ghid-instalare (instalarea pentru un începător, modul A)", () => {
  it("modul A; ramura faza-ghid-instalare, etichetele pre-faza-ghid-instalare și faza-ghid-instalare-completa", () => {
    expect(modeOf("ghid-instalare")).toBe("A");
    expect(branchOf("ghid-instalare")).toBe("faza-ghid-instalare");
    expect(tagsOf("ghid-instalare")).toEqual({
      pre: "pre-faza-ghid-instalare",
      done: "faza-ghid-instalare-completa",
    });
    expect(isValidPhaseId("ghid-instalare")).toBe(true);
  });

  it("garda de aprobări îi tratează ramura ca pe o ramură de fază", () => {
    const branch = branchOf("ghid-instalare");
    expect(isPhaseBranch(branch)).toBe(true);
    const problems = approvalsGuardProblems({
      branch,
      baseAvailable: true,
      ci: false,
      touchingCommits: ["abc1234"],
    });
    expect(problems).toHaveLength(1);
  });
});

describe("docs/20 §3: rândul mini-fazei ghid-instalare", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`ghid-instalare` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑 S1",
    "o dependență nouă sau o migrație",
    "antete de securitate sau drepturile bazei slăbite",
    "`APP_KEY` pierdut sau afișat în loguri",
    "o comandă către `ecom`",
    "un test intermitent în zona fazei",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza verificare-completa (proba punct cu punct, modul A)", () => {
  it("modul A; ramura faza-verificare-completa și etichetele ei", () => {
    expect(modeOf("verificare-completa")).toBe("A");
    expect(branchOf("verificare-completa")).toBe("faza-verificare-completa");
    expect(tagsOf("verificare-completa")).toEqual({
      pre: "pre-faza-verificare-completa",
      done: "faza-verificare-completa-completa",
    });
    expect(isValidPhaseId("verificare-completa")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei verificare-completa", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`verificare-completa` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "o comandă către `ecom`",
    "pierdere de date",
    "secrete sau date reale în repo",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza reparatii-2 (facturile în așteptare și deblocarea conturilor, modul A)", () => {
  it("modul A; ramura faza-reparatii-2 și etichetele ei", () => {
    expect(modeOf("reparatii-2")).toBe("A");
    expect(branchOf("reparatii-2")).toBe("faza-reparatii-2");
    expect(tagsOf("reparatii-2")).toEqual({
      pre: "pre-faza-reparatii-2",
      done: "faza-reparatii-2-completa",
    });
    expect(isValidPhaseId("reparatii-2")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei reparatii-2", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`reparatii-2` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "factură sau storno dublu",
    "a sumelor, a TVA-ului, a comenzilor sau a plăților",
    "limite de conectare slăbite",
    "migrație sau dependență nouă",
    "un test existent slăbit",
    "o comandă către `ecom`",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza cerinte-legale (retragerea din contract, ANPC și notificarea de garanție, modul B)", () => {
  it("modul B; ramura faza-cerinte-legale și etichetele ei", () => {
    expect(modeOf("cerinte-legale")).toBe("B");
    expect(branchOf("cerinte-legale")).toBe("faza-cerinte-legale");
    expect(tagsOf("cerinte-legale")).toEqual({
      pre: "pre-faza-cerinte-legale",
      done: "faza-cerinte-legale-completa",
    });
    expect(isValidPhaseId("cerinte-legale")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei cerinte-legale", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **B — autonom cu poartă umană**"));
  const entry = row?.split("`cerinte-legale` (")[1] ?? "";

  it.each([
    "cu linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "declarație de retragere refuzată sau pierdută",
    "bani sau stoc mișcați automat",
    "dacă o comandă sau un email există",
    "o migrare care nu e doar aditivă",
    "o pagină legală deja publicată suprascrisă",
    "fișier oficial modificat sau luat din altă sursă",
    "dependență nouă",
    "date ale firmei utilizatorului în cod",
    "o comandă către `ecom`",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza despre-pachet (prezentarea din instrucțiunile de instalare, modul A)", () => {
  it("modul A; ramura faza-despre-pachet și etichetele ei", () => {
    expect(modeOf("despre-pachet")).toBe("A");
    expect(branchOf("despre-pachet")).toBe("faza-despre-pachet");
    expect(tagsOf("despre-pachet")).toEqual({
      pre: "pre-faza-despre-pachet",
      done: "faza-despre-pachet-completa",
    });
    expect(isValidPhaseId("despre-pachet")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei despre-pachet", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`despre-pachet` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "cod de aplicație",
    "dependență",
    "migrație",
    "`.github/`",
    "`audit_log`",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza functii-optionale (pornirea și oprirea funcțiilor din administrare, modul A)", () => {
  it("modul A; ramura faza-functii-optionale și etichetele ei", () => {
    expect(modeOf("functii-optionale")).toBe("A");
    expect(branchOf("functii-optionale")).toBe("faza-functii-optionale");
    expect(tagsOf("functii-optionale")).toEqual({
      pre: "pre-faza-functii-optionale",
      done: "faza-functii-optionale-completa",
    });
    expect(isValidPhaseId("functii-optionale")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei functii-optionale", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`functii-optionale` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "migrație",
    "`.github/`",
    "bani, sold sau puncte ale unui client pierdute",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza lucrari (modulul «Lucrări», portofoliu, modul A)", () => {
  it("modul A; ramura faza-lucrari și etichetele ei", () => {
    expect(modeOf("lucrari")).toBe("A");
    expect(branchOf("lucrari")).toBe("faza-lucrari");
    expect(tagsOf("lucrari")).toEqual({
      pre: "pre-faza-lucrari",
      done: "faza-lucrari-completa",
    });
    expect(isValidPhaseId("lucrari")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei lucrari", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`lucrari` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o ciornă ajunsă public",
    "conținut nesanitizat în pagină",
    "o scriere fără permisiune sau fără jurnal",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza tema-piatra-apa (tema de aspect «Piatră și apă», modul A)", () => {
  it("modul A; ramura faza-tema-piatra-apa și etichetele ei", () => {
    expect(modeOf("tema-piatra-apa")).toBe("A");
    expect(branchOf("tema-piatra-apa")).toBe("faza-tema-piatra-apa");
    expect(tagsOf("tema-piatra-apa")).toEqual({
      pre: "pre-faza-tema-piatra-apa",
      done: "faza-tema-piatra-apa-completa",
    });
    expect(isValidPhaseId("tema-piatra-apa")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei tema-piatra-apa", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`tema-piatra-apa` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o ciornă ajunsă public",
    "conținut nesanitizat în pagină",
    "o scriere fără permisiune sau fără jurnal",
    "un element legal dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza admin-temelie (designul nou al adminului, partea 1, modul A)", () => {
  it("modul A; ramura faza-admin-temelie și etichetele ei", () => {
    expect(modeOf("admin-temelie")).toBe("A");
    expect(branchOf("admin-temelie")).toBe("faza-admin-temelie");
    expect(tagsOf("admin-temelie")).toEqual({
      pre: "pre-faza-admin-temelie",
      done: "faza-admin-temelie-completa",
    });
    expect(isValidPhaseId("admin-temelie")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei admin-temelie", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`admin-temelie` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "un ecran sau o funcție care nu mai e accesibilă",
    "o permisiune lărgită",
    "o schimbare în magazinul văzut de clienți",
    "o schimbare în comenzi, bani, stoc sau facturi",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza admin-panou-comenzi (designul nou al adminului, partea 2, modul A)", () => {
  it("modul A; ramura faza-admin-panou-comenzi și etichetele ei", () => {
    expect(modeOf("admin-panou-comenzi")).toBe("A");
    expect(branchOf("admin-panou-comenzi")).toBe("faza-admin-panou-comenzi");
    expect(tagsOf("admin-panou-comenzi")).toEqual({
      pre: "pre-faza-admin-panou-comenzi",
      done: "faza-admin-panou-comenzi-completa",
    });
    expect(isValidPhaseId("admin-panou-comenzi")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei admin-panou-comenzi", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`admin-panou-comenzi` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o stare sau tranziție nouă de comandă",
    "o schimbare în comenzi, bani, stoc, facturi sau în magazinul văzut de clienți",
    "o permisiune lărgită",
    "o funcție care nu mai e accesibilă",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza admin-ecrane (designul nou al adminului, partea 3, modul A)", () => {
  it("modul A; ramura faza-admin-ecrane și etichetele ei", () => {
    expect(modeOf("admin-ecrane")).toBe("A");
    expect(branchOf("admin-ecrane")).toBe("faza-admin-ecrane");
    expect(tagsOf("admin-ecrane")).toEqual({
      pre: "pre-faza-admin-ecrane",
      done: "faza-admin-ecrane-completa",
    });
    expect(isValidPhaseId("admin-ecrane")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei admin-ecrane", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`admin-ecrane` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "un ecran, un câmp sau o funcție care nu mai e accesibilă",
    "o permisiune lărgită",
    "o schimbare în comenzi, bani, stoc, facturi sau în magazinul văzut de clienți",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza editor-pagini (editare direct pe site, partea 1, modul A)", () => {
  it("modul A; ramura faza-editor-pagini și etichetele ei", () => {
    expect(modeOf("editor-pagini")).toBe("A");
    expect(branchOf("editor-pagini")).toBe("faza-editor-pagini");
    expect(tagsOf("editor-pagini")).toEqual({
      pre: "pre-faza-editor-pagini",
      done: "faza-editor-pagini-completa",
    });
    expect(isValidPhaseId("editor-pagini")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei editor-pagini", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`editor-pagini` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o ciornă ajunsă public",
    "conținut nesanitizat în pagină",
    "o scriere fără permisiune sau fără jurnal",
    "cod de editare ajuns la vizitatori",
    "un element legal dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza editor-magazin (editare direct pe site, partea 2, modul A)", () => {
  it("modul A; ramura faza-editor-magazin și etichetele ei", () => {
    expect(modeOf("editor-magazin")).toBe("A");
    expect(branchOf("editor-magazin")).toBe("faza-editor-magazin");
    expect(tagsOf("editor-magazin")).toEqual({
      pre: "pre-faza-editor-magazin",
      done: "faza-editor-magazin-completa",
    });
    expect(isValidPhaseId("editor-magazin")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei editor-magazin", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`editor-magazin` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o ciornă ajunsă public",
    "conținut nesanitizat",
    "o scriere fără permisiune sau fără jurnal",
    "cod de editare ajuns la vizitatori",
    "un element legal dispărut sau golit",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza corectie-texte (textele rămase în cod și un contrast, modul A)", () => {
  it("modul A; ramura faza-corectie-texte și etichetele ei", () => {
    expect(modeOf("corectie-texte")).toBe("A");
    expect(branchOf("corectie-texte")).toBe("faza-corectie-texte");
    expect(tagsOf("corectie-texte")).toEqual({
      pre: "pre-faza-corectie-texte",
      done: "faza-corectie-texte-completa",
    });
    expect(isValidPhaseId("corectie-texte")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei corectie-texte", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`corectie-texte` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o schimbare în logica de comandă, plată, voucher sau puncte",
    "un element legal editabil, ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza finisaje-a (teste nestabile, contrast, texte din emailuri și factură, modul A)", () => {
  it("modul A; ramura faza-finisaje-a și etichetele ei", () => {
    expect(modeOf("finisaje-a")).toBe("A");
    expect(branchOf("finisaje-a")).toBe("faza-finisaje-a");
    expect(tagsOf("finisaje-a")).toEqual({
      pre: "pre-faza-finisaje-a",
      done: "faza-finisaje-a-completa",
    });
    expect(isValidPhaseId("finisaje-a")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei finisaje-a", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`finisaje-a` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o schimbare de sume, TVA sau logică de comandă, plată, voucher, puncte ori facturare",
    "un element legal editabil, ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza finisaje-b (finisajele dinainte de LIVE, modul A)", () => {
  it("modul A; ramura faza-finisaje-b și etichetele ei", () => {
    expect(modeOf("finisaje-b")).toBe("A");
    expect(branchOf("finisaje-b")).toBe("faza-finisaje-b");
    expect(tagsOf("finisaje-b")).toEqual({
      pre: "pre-faza-finisaje-b",
      done: "faza-finisaje-b-completa",
    });
    expect(isValidPhaseId("finisaje-b")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei finisaje-b", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`finisaje-b` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă sau versiune majoră",
    "o migrare care modifică sau șterge date existente",
    "`.github/`",
    "o schimbare de sume, TVA sau logică de plată, voucher, puncte ori facturare",
    "un element legal ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza finisaje-c (contactul și construirea incompletă, modul A)", () => {
  it("modul A; ramura faza-finisaje-c și etichetele ei", () => {
    expect(modeOf("finisaje-c")).toBe("A");
    expect(branchOf("finisaje-c")).toBe("faza-finisaje-c");
    expect(tagsOf("finisaje-c")).toEqual({
      pre: "pre-faza-finisaje-c",
      done: "faza-finisaje-c-completa",
    });
    expect(isValidPhaseId("finisaje-c")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei finisaje-c", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`finisaje-c` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă sau versiune schimbată",
    "o migrare",
    "`.github/`",
    "o schimbare în logica de comandă, plată, voucher, puncte sau facturare",
    "un element legal ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza finisaje-d (formularele asistentului și ale administrării, modul A)", () => {
  it("modul A; ramura faza-finisaje-d și etichetele ei", () => {
    expect(modeOf("finisaje-d")).toBe("A");
    expect(branchOf("finisaje-d")).toBe("faza-finisaje-d");
    expect(tagsOf("finisaje-d")).toEqual({
      pre: "pre-faza-finisaje-d",
      done: "faza-finisaje-d-completa",
    });
    expect(isValidPhaseId("finisaje-d")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei finisaje-d", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`finisaje-d` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă sau versiune schimbată",
    "o migrare",
    "`.github/`",
    "o schimbare în logica de instalare, autentificare, comandă, plată sau facturare",
    "un element legal ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza finisaje-e (erorile de hidratare React, modul A)", () => {
  it("modul A; ramura faza-finisaje-e și etichetele ei", () => {
    expect(modeOf("finisaje-e")).toBe("A");
    expect(branchOf("finisaje-e")).toBe("faza-finisaje-e");
    expect(tagsOf("finisaje-e")).toEqual({
      pre: "pre-faza-finisaje-e",
      done: "faza-finisaje-e-completa",
    });
    expect(isValidPhaseId("finisaje-e")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei finisaje-e", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`finisaje-e` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă sau versiune schimbată",
    "o migrare",
    "`.github/`",
    "o schimbare în logica de instalare, autentificare, comandă, plată sau facturare",
    "un element legal ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza exemplu-neutru (exemplu neutru în previzualizarea din «Aspect», modul A)", () => {
  it("modul A; ramura faza-exemplu-neutru și etichetele ei", () => {
    expect(modeOf("exemplu-neutru")).toBe("A");
    expect(branchOf("exemplu-neutru")).toBe("faza-exemplu-neutru");
    expect(tagsOf("exemplu-neutru")).toEqual({
      pre: "pre-faza-exemplu-neutru",
      done: "faza-exemplu-neutru-completa",
    });
    expect(isValidPhaseId("exemplu-neutru")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei exemplu-neutru", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`exemplu-neutru` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă sau versiune schimbată",
    "o migrare",
    "`.github/`",
    "o schimbare de logică",
    "un element legal ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza neutru-oferte (cursa din plata ofertelor și exemple neutre, modul A)", () => {
  it("modul A; ramura faza-neutru-oferte și etichetele ei", () => {
    expect(modeOf("neutru-oferte")).toBe("A");
    expect(branchOf("neutru-oferte")).toBe("faza-neutru-oferte");
    expect(tagsOf("neutru-oferte")).toEqual({
      pre: "pre-faza-neutru-oferte",
      done: "faza-neutru-oferte-completa",
    });
    expect(isValidPhaseId("neutru-oferte")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei neutru-oferte", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`neutru-oferte` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă sau versiune schimbată",
    "o migrare",
    "`.github/`",
    "o schimbare de logică în afara plății ofertei",
    "un element legal ascuns sau dispărut",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza copii-si-email (copii de siguranță și capitolul de email, modul A)", () => {
  it("modul A; ramura faza-copii-si-email și etichetele ei", () => {
    expect(modeOf("copii-si-email")).toBe("A");
    expect(branchOf("copii-si-email")).toBe("faza-copii-si-email");
    expect(tagsOf("copii-si-email")).toEqual({
      pre: "pre-faza-copii-si-email",
      done: "faza-copii-si-email-completa",
    });
    expect(isValidPhaseId("copii-si-email")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei copii-si-email", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`copii-si-email` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "o migrare care nu e doar aditivă",
    "altă dependență nouă decât `rclone`",
    "versiuni de dependențe schimbate",
    "`.github/`",
    "o schimbare în plăți, comenzi sau stoc",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza proba-vps (proba automată pe server, modul A)", () => {
  it("modul A; ramura faza-proba-vps și etichetele ei", () => {
    expect(modeOf("proba-vps")).toBe("A");
    expect(branchOf("proba-vps")).toBe("faza-proba-vps");
    expect(tagsOf("proba-vps")).toEqual({
      pre: "pre-faza-proba-vps",
      done: "faza-proba-vps-completa",
    });
    expect(isValidPhaseId("proba-vps")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei proba-vps", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`proba-vps` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "dependență nouă sau versiune schimbată",
    "o migrare",
    "`.github/`",
    "schimbare în codul aplicației",
    "un test existent slăbit",
    "un job de CI picat nu se relansează",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

describe("mini-faza reparatii-proba (defectele găsite de proba cap-coadă, modul A)", () => {
  it("modul A; ramura faza-reparatii-proba și etichetele ei", () => {
    expect(modeOf("reparatii-proba")).toBe("A");
    expect(branchOf("reparatii-proba")).toBe("faza-reparatii-proba");
    expect(tagsOf("reparatii-proba")).toEqual({
      pre: "pre-faza-reparatii-proba",
      done: "faza-reparatii-proba-completa",
    });
    expect(isValidPhaseId("reparatii-proba")).toBe(true);
  });
});

describe("docs/20 §3: rândul mini-fazei reparatii-proba", () => {
  const row = readFileSync(new URL("../../docs/20-mod-autonom.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .find((line) => line.startsWith("| **A — autonom**"));
  const entry = row?.split("`reparatii-proba` (")[1] ?? "";

  it.each([
    "fără linie în `docs/AUTONOM-APROBARI.md`",
    "🛑",
    "o migrare",
    "dependență nouă sau versiune schimbată",
    "altă schimbare în `.github/` decât limita de timp a jobului `e2e-isolated`",
    "`docs/AUTONOM-APROBARI.md` atins",
    "o schimbare de prețuri, TVA, plăți, stoc sau facturare în afara celor cerute",
    "un test existent slăbit",
  ])("lista de opriri numește: %s", (phrase) => {
    expect(entry).toContain(phrase);
  });
});

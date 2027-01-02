/**
 * Raportul probei: un singur fișier HTML, cu tot ce a trecut, a picat (cu captură) și s-a sărit (cu motiv), pașii pe care
 * îi face proprietarul cu mâna (scriși pentru un începător) și pașii care nu se aplică pe server. Nu conține datele de
 * conectare.
 */
import type { ClassifiedStep } from "./classification";
import { CARDS, REASONS, type ManualCard } from "./manual";
import type { ProbeOutcome, RunResult } from "./runner";

export interface ReportInput {
  server: string;
  tag: string;
  startedAt: Date;
  result: RunResult;
  steps: ClassifiedStep[];
  /** Observații despre rulare (de exemplu: lista locală de pași lipsește). */
  notes: string[];
  /** Numerele comenzilor plasate de probă, pentru pașii făcuți cu mâna. */
  orders: string[];
}

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const list = (items: readonly string[], ordered = false) => {
  const tag = ordered ? "ol" : "ul";
  return `<${tag}>${items.map((item) => `<li>${escape(item)}</li>`).join("")}</${tag}>`;
};

/** Unde începe textul tehnic al unei erori de browser. */
const TECHNICAL = /expect\(|\b(?:page|locator|apiRequestContext)\.\w+:/;

/** Ce s-a văzut: propoziția pe înțeles rămâne la vedere, restul se pliază. */
function problem(text: string): string {
  const at = text.search(TECHNICAL);
  if (at < 0) return escape(text);
  const plain = text.slice(0, at).replace(/[:\s]+$/, "");
  return (
    `${escape(plain || "Un pas nu a decurs cum trebuia.")}` +
    `<details><summary>Detalii tehnice</summary><pre>${escape(text.slice(at))}</pre></details>`
  );
}

const where = (step: ClassifiedStep) =>
  `${step.source === "T" ? "lista ta" : "VERIFICARI.md"} · ${step.section} · ${step.label}`;

const stepList = (steps: readonly ClassifiedStep[]) =>
  `<ul>${steps
    .map((step) => `<li><small>${escape(where(step))}</small><br>${escape(step.text)}</li>`)
    .join("")}</ul>`;

export interface Counts {
  automat: number;
  manual: number;
  neaplicabil: number;
  neclasificat: number;
  dubluri: number;
}

/** Numărul de pași unici din liste, pe clase; dublurile dintre cele două liste se numără o dată. */
export function countSteps(steps: readonly ClassifiedStep[]): Counts {
  const own = steps.filter((step) => step.duplicateOf === null);
  const of = (kind: "A" | "M" | "N") => own.filter((step) => step.cls?.kind === kind).length;
  return {
    automat: of("A"),
    manual: of("M"),
    neaplicabil: of("N"),
    neclasificat: own.filter((step) => step.cls === null).length,
    dubluri: steps.length - own.length,
  };
}

function outcomeBlock(outcome: ProbeOutcome, steps: readonly ClassifiedStep[]): string {
  const covered = steps.filter(
    (step) =>
      step.duplicateOf === null &&
      step.cls?.kind === "A" &&
      step.cls.probes.includes(outcome.id.replace(/-telefon$/, "")),
  );
  return [
    `<section class="probe ${outcome.status}">`,
    `<h3>${escape(outcome.title)}</h3>`,
    outcome.detail.length > 0
      ? `<ul>${outcome.detail.map((item) => `<li>${problem(item)}</li>`).join("")}</ul>`
      : "",
    outcome.screenshot
      ? `<img alt="Ce s-a văzut" src="data:image/jpeg;base64,${outcome.screenshot}">`
      : "",
    covered.length > 0
      ? `<details><summary>Pașii din liste (${covered.length})</summary>${stepList(covered)}</details>`
      : "",
    "</section>",
  ].join("");
}

const WHEN: Record<ManualCard["when"], string> = {
  acum: "De făcut acum, pe serverul de probă",
  "cand-ai-contul": "Când ai contul sau cheia furnizorului",
  "la-lansare": "La lansare sau la următoarea instalare",
};

function manualSection(steps: readonly ClassifiedStep[]): string {
  const byCard = new Map<string, ClassifiedStep[]>();
  const remaining = new Set<string>();
  for (const step of steps) {
    if (step.duplicateOf !== null) continue;
    if (step.cls?.kind === "M")
      byCard.set(step.cls.card, [...(byCard.get(step.cls.card) ?? []), step]);
    if (step.cls?.kind === "A" && step.cls.rest !== null) remaining.add(step.cls.rest);
  }
  return (Object.keys(WHEN) as ManualCard["when"][])
    .map((when) => {
      const cards = Object.entries(CARDS).filter(
        ([id, card]) => card.when === when && (byCard.has(id) || remaining.has(id)),
      );
      if (cards.length === 0) return "";
      return `<h3>${WHEN[when]}</h3>${cards
        .map(([id, card]) => {
          const own = byCard.get(id) ?? [];
          return [
            `<section class="card"><h4>☐ ${escape(card.title)}</h4>`,
            list(card.steps, true),
            own.length > 0
              ? `<details><summary>Pașii din liste acoperiți de acest card (${own.length})</summary>${stepList(own)}</details>`
              : "",
            "</section>",
          ].join("");
        })
        .join("")}`;
    })
    .join("");
}

function notApplicable(steps: readonly ClassifiedStep[]): string {
  return Object.entries(REASONS)
    .map(([reason, text]) => {
      const own = steps.filter(
        (step) => step.duplicateOf === null && step.cls?.kind === "N" && step.cls.reason === reason,
      );
      if (own.length === 0) return "";
      return `<details><summary>${escape(text)} (${own.length})</summary>${stepList(own)}</details>`;
    })
    .join("");
}

const STYLE = `body{font:16px/1.5 system-ui,sans-serif;max-width:52rem;margin:0 auto;padding:1rem;color:#1b1b1f}
h2{margin-top:2.5rem;border-bottom:2px solid #ddd}
.probe,.card{border:1px solid #ddd;border-left-width:6px;border-radius:6px;padding:.25rem 1rem;margin:.75rem 0}
.picat{border-left-color:#b3261e}.sarit{border-left-color:#a66a00}.trecut{border-left-color:#1e7d32}
.card{border-left-color:#3355aa}
.stop{background:#fde7e9;border:2px solid #b3261e;border-radius:6px;padding:0 1rem}
img{max-width:100%;border:1px solid #ccc}small{color:#555}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}`;

export function buildReport(input: ReportInput): string {
  const { result, steps } = input;
  const by = (status: ProbeOutcome["status"]) =>
    result.outcomes.filter((outcome) => outcome.status === status);
  const failed = by("picat");
  const skipped = by("sarit");
  const passed = by("trecut");
  const counts = countSteps(steps);
  const unclassified = steps.filter((step) => step.cls === null && step.duplicateOf === null);
  const when = new Intl.DateTimeFormat("ro-RO", { dateStyle: "long", timeStyle: "short" });
  const section = (title: string, outcomes: ProbeOutcome[]) =>
    outcomes.length === 0
      ? ""
      : `<h2>${title} (${outcomes.length})</h2>${outcomes
          .map((outcome) => outcomeBlock(outcome, steps))
          .join("")}`;
  return [
    '<!doctype html><html lang="ro"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>Raportul probei ${escape(input.tag)}</title><style>${STYLE}</style></head><body>`,
    `<h1>Raportul probei ${escape(input.tag)}</h1>`,
    `<p>${escape(input.server)} · ${escape(when.format(input.startedAt))}</p>`,
    `<p><strong>Probe automate: ${passed.length} trecute, ${failed.length} picate, ${skipped.length} sărite.</strong><br>`,
    `Pași din liste: ${counts.automat} automați, ${counts.manual} manuali, ${counts.neaplicabil} care nu se aplică pe server`,
    counts.neclasificat > 0 ? `, ${counts.neclasificat} neclasificați` : "",
    ` (plus ${counts.dubluri} dubluri între cele două liste).</p>`,
    result.stopped.length > 0
      ? `<div class="stop"><h2>Proba s-a oprit din motive de siguranță</h2>${list(result.stopped)}</div>`
      : "",
    input.notes.length > 0 ? list(input.notes) : "",
    input.orders.length > 0
      ? `<p>Comenzile făcute de probă: ${escape(input.orders.join(", "))}.</p>`
      : "",
    "<p>După ce termini, <strong>restaurează copia de siguranță</strong> făcută înainte de probă.</p>",
    section("Picate", failed),
    section("Sărite", skipped),
    unclassified.length > 0
      ? `<h2>Pași adăugați după această versiune a probei: sărite (${unclassified.length})</h2>${stepList(unclassified)}`
      : "",
    section("Trecute", passed),
    "<h2>Pașii tăi, cu mâna</h2>",
    manualSection(steps),
    "<h2>Nu se aplică pe server</h2>",
    notApplicable(steps),
    "</body></html>",
  ].join("\n");
}

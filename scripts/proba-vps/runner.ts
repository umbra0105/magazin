/**
 * Ordinea probelor, fără browser: poarta de siguranță întâi, apoi fiecare probă pe rând. Dacă poarta găsește un motiv de
 * oprire (sau nu poate verifica), nicio probă nu pornește. O probă picată nu le oprește pe celelalte; cele care depind
 * de ea sunt sărite, cu motivul scris.
 */
export type Status = "trecut" | "picat" | "sarit";

export interface ProbeOutcome {
  id: string;
  title: string;
  status: Status;
  /** Ce s-a văzut (picat) sau de ce s-a sărit. */
  detail: string[];
  /** Captură JPEG în base64, doar la probele picate. */
  screenshot: string | null;
}

/** Proba nu se poate face aici; motivul apare în raport. */
export class SkipProbe extends Error {}

/** Ceva ce face periculoasă continuarea: se opresc toate probele următoare. */
export class StopRun extends Error {}

export interface Probe<C> {
  id: string;
  title: string;
  /** Probele care trebuie să fi trecut înainte. */
  needs?: readonly string[];
  run(context: C): Promise<void>;
}

export interface OpenProbe<C> {
  context: C;
  /** Închide ferestrele probei și întoarce ce a mai observat (consolă, răspunsuri greșite, verificări picate). */
  finish(failed: boolean): Promise<{ problems: string[]; screenshot: string | null }>;
}

export interface ProbeHost<C> {
  open(probe: { id: string }): Promise<OpenProbe<C>>;
}

export interface RunOptions<C> {
  probes: readonly Probe<C>[];
  /** Motivele de oprire; listă goală = se poate începe. */
  gate(): Promise<string[]>;
  host: ProbeHost<C>;
  redact(text: string): string;
  say(line: string): void;
}

export interface RunResult {
  stopped: string[];
  outcomes: ProbeOutcome[];
}

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

/** Mesajul unei erori, scurtat și fără culorile de terminal. */
export function describeError(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).replace(ANSI, "");
  return text.length > 700 ? `${text.slice(0, 700)}…` : text;
}

export async function runProbes<C>(options: RunOptions<C>): Promise<RunResult> {
  const { probes, host, redact, say } = options;
  const outcomes: ProbeOutcome[] = [];
  let stopped: string[];
  try {
    stopped = await options.gate();
  } catch (error) {
    stopped = [`Siguranțele nu au putut fi verificate: ${describeError(error)}`];
  }
  stopped = stopped.map(redact);

  const status = new Map<string, Status>();
  const record = (probe: Probe<C>, result: Status, detail: string[], screenshot: string | null) => {
    status.set(probe.id, result);
    outcomes.push({
      id: probe.id,
      title: probe.title,
      status: result,
      detail: detail.map(redact),
      screenshot,
    });
  };

  for (const probe of probes) {
    if (stopped.length > 0) {
      record(probe, "sarit", ["Proba s-a oprit din motive de siguranță."], null);
      continue;
    }
    const missing = (probe.needs ?? []).filter((id) => status.get(id) !== "trecut");
    if (missing.length > 0) {
      record(
        probe,
        "sarit",
        [`Depinde de proba «${missing.join("», «")}», care nu a trecut.`],
        null,
      );
      continue;
    }
    say(`… ${probe.title}`);
    let open: OpenProbe<C>;
    try {
      open = await host.open(probe);
    } catch (error) {
      record(probe, "picat", [describeError(error)], null);
      continue;
    }
    let thrown: unknown = null;
    try {
      await probe.run(open.context);
    } catch (error) {
      thrown = error;
    }
    const skipped = thrown instanceof SkipProbe;
    const { problems, screenshot } = await open.finish(thrown !== null && !skipped);
    if (thrown instanceof StopRun) {
      stopped = [redact(thrown.message)];
      record(probe, "picat", [thrown.message, ...problems], screenshot);
    } else if (skipped && problems.length === 0) {
      record(probe, "sarit", [(thrown as SkipProbe).message], null);
    } else {
      const detail = [...(thrown && !skipped ? [describeError(thrown)] : []), ...problems];
      record(probe, detail.length > 0 ? "picat" : "trecut", detail, screenshot);
    }
    say(`  ${status.get(probe.id)?.toUpperCase()}`);
  }
  return { stopped, outcomes };
}

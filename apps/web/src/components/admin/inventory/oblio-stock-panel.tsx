"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@ecom/ui";
import {
  readOblioManagements,
  saveOblioReadManagements,
  setOblioDemoStock,
  simulateStaleStock,
  syncOblioStockNow,
} from "@/app/(admin)/admin/produse/stoc/sincronizare/actions";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.inventory.oblioStock;

type Management = { workStation: string; management: string };

const keyOf = (value: Management): string => JSON.stringify([value.workStation, value.management]);
const labelOf = (value: Management): string =>
  value.workStation ? `${value.management} (${value.workStation})` : value.management;

function Feedback({ status, problem }: { status: string | null; problem: string | null }) {
  return (
    <>
      <span role="status" aria-live="polite" className="text-body text-ink-secondary">
        {status}
      </span>
      {problem && (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      )}
    </>
  );
}

export function OblioSyncNow() {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = () => {
    setStatus(null);
    setProblem(null);
    start(async () => {
      const result = await syncOblioStockNow({});
      if (result.status === "applied") setStatus(m.sync.applied(result.counters.matched));
      else if (result.status === "failed") setProblem(result.message);
      else if (result.status === "busy") setStatus(m.sync.busy);
      else setProblem(m.sync.notConfigured);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" disabled={pending} onClick={run} data-oblio-sync>
        {pending ? m.sync.running : m.sync.button}
      </Button>
      <Feedback status={status} problem={problem} />
    </div>
  );
}

export function OblioManagements({ saved }: { saved: Management[] }) {
  const router = useRouter();
  const [list, setList] = useState<Management[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(saved.map(keyOf)));
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const read = () => {
    setStatus(null);
    setProblem(null);
    start(async () => {
      const result = await readOblioManagements({});
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      setList(result.managements);
      if (result.managements.length === 0) setProblem(m.managements.empty);
    });
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || !list) return;
    setStatus(null);
    setProblem(null);
    start(async () => {
      const result = await saveOblioReadManagements({
        managements: list.filter((item) => chosen.has(keyOf(item))),
      });
      if (!result.ok) {
        setProblem(m.managements.saveFailed);
        return;
      }
      setStatus(m.managements.saved);
      router.refresh();
    });
  };

  return (
    <form noValidate onSubmit={save} className="flex flex-col items-start gap-3">
      <UntilActive>
        <Button type="button" variant="outline" disabled={pending} onClick={read}>
          {m.managements.read}
        </Button>
        {list && list.length > 0 && (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">{m.managements.heading}</legend>
              {list.map((item) => (
                <label key={keyOf(item)} className="flex items-center gap-2 text-body">
                  <input
                    type="checkbox"
                    checked={chosen.has(keyOf(item))}
                    disabled={pending}
                    onChange={(event) => {
                      const next = new Set(chosen);
                      if (event.target.checked) next.add(keyOf(item));
                      else next.delete(keyOf(item));
                      setStatus(null);
                      setChosen(next);
                    }}
                  />
                  {labelOf(item)}
                </label>
              ))}
            </fieldset>
            <Button type="submit" disabled={pending}>
              {m.managements.save}
            </Button>
          </>
        )}
        <Feedback status={status} problem={problem} />
      </UntilActive>
    </form>
  );
}

/** Doar în dezvoltare: stoc inventat, ca ecranul și alerta să poată fi verificate fără cont Oblio. */
export function OblioDemoControls({ mode }: { mode: "off" | "on" | "fail" }) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const set = (next: "off" | "on" | "fail") => {
    setStatus(null);
    start(async () => {
      await setOblioDemoStock({ mode: next });
      router.refresh();
    });
  };
  const stale = () => {
    setStatus(null);
    start(async () => {
      const result = await simulateStaleStock({});
      setStatus(result.alerts > 0 ? m.demo.alerted : m.demo.noAlert);
      router.refresh();
    });
  };

  return (
    <section
      aria-labelledby="oblio-demo"
      data-oblio-demo={mode}
      className="flex flex-col items-start gap-3 rounded-lg bg-surface-subtle p-4"
    >
      <h2 id="oblio-demo" className="text-section">
        {m.demo.heading}
      </h2>
      <p className="text-body text-ink-secondary">{m.demo.help}</p>
      <p className="text-body">{m.demo.modes[mode]}</p>
      <div className="flex flex-wrap gap-2">
        {mode !== "on" && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => set("on")}>
            {m.demo.on}
          </Button>
        )}
        {mode === "on" && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => set("fail")}>
            {m.demo.fail}
          </Button>
        )}
        {mode !== "off" && (
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={stale}>
              {m.demo.stale}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => set("off")}>
              {m.demo.off}
            </Button>
          </>
        )}
      </div>
      <span role="status" aria-live="polite" className="text-body text-ink-secondary">
        {status}
      </span>
    </section>
  );
}

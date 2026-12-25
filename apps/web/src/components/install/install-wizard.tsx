"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { InstallStep, InstallView } from "@ecom/core";
import { Button, buttonVariants } from "@ecom/ui";
import Link from "@/components/store-link";
import { getMessages } from "@/messages";
import {
  AppearanceStep,
  CodeStep,
  CompanyStep,
  ContentStep,
  EmailStep,
  FinalizeStep,
  RequirementsStep,
  StoreStep,
} from "./steps";
import type { InstallData, StepProps } from "./types";

const m = getMessages().install;

type ScreenStep = "code" | InstallStep | "finalize";

const ORDER: readonly Exclude<ScreenStep, "code">[] = [
  "requirements",
  "store",
  "company",
  "appearance",
  "email",
  "content",
  "finalize",
];

/**
 * Asistentul de instalare: lista pașilor și pasul curent. Starea adevărată e pe server (ce e făcut, ce urmează); aici doar
 * revenirea la un pas deja făcut și ecranul de încheiere, după care `/install` nu mai există.
 */
export function InstallWizardUi({ view, data }: { view: InstallView; data: InstallData | null }) {
  const router = useRouter();
  const [selected, setSelected] = useState<ScreenStep | null>(null);
  const [finished, setFinished] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const current: ScreenStep = view.stage === "steps" ? view.current : "code";
  const done: readonly ScreenStep[] = view.stage === "steps" ? view.done : [];
  const shown: ScreenStep = view.stage === "steps" ? (selected ?? current) : "code";
  const withCode = view.stage !== "steps" || view.codeRequired;
  const list: ScreenStep[] = withCode ? ["code", ...ORDER] : [...ORDER];

  useEffect(() => {
    // la schimbarea pasului, cititoarele de ecran și tastatura pornesc de la titlul lui
    if (firstRender.current) firstRender.current = false;
    else heading.current?.focus();
  }, [shown, finished]);

  const step: StepProps = {
    onDone: () => {
      setSelected(null);
      router.refresh();
    },
    // sesiune expirată sau pași schimbați în altă fereastră: serverul spune unde suntem
    onStale: () => {
      setSelected(null);
      router.refresh();
    },
  };

  if (finished) {
    return (
      <Frame>
        <div className="flex flex-col gap-4" data-install-finished>
          <h2 ref={heading} tabIndex={-1} className="text-section outline-none">
            {m.finished.title}
          </h2>
          <p>{m.finished.text}</p>
          <p className="text-body text-ink-secondary">{m.finished.appKey}</p>
          <p className="text-body text-ink-secondary">{m.finished.installCode}</p>
          <Link
            href="/autentificare?next=%2Fadmin"
            className={buttonVariants({ className: "self-start" })}
          >
            {m.finished.login}
          </Link>
        </div>
      </Frame>
    );
  }

  if (view.stage === "missing-code") {
    return (
      <Frame>
        <div className="flex flex-col gap-2" data-install-missing-code>
          <h2 className="text-section">{m.missingCode.title}</h2>
          <p>{view.reason === "absent" ? m.missingCode.absent : m.missingCode.invalid}</p>
          <p className="text-body text-ink-secondary">{m.missingCode.help}</p>
        </div>
      </Frame>
    );
  }

  const position = list.indexOf(shown) + 1;
  return (
    <Frame>
      <nav aria-label={m.progress}>
        <ol className="flex flex-wrap gap-2">
          {list.map((name, index) => {
            const isDone = name === "code" ? view.stage === "steps" : done.includes(name);
            const reachable =
              view.stage === "steps" && name !== "code" && (isDone || name === current);
            const label = `${index + 1}. ${m.steps[name]}`;
            return (
              <li key={name} aria-current={name === shown ? "step" : undefined}>
                <Button
                  size="sm"
                  variant={name === shown ? "default" : "outline"}
                  disabled={!reachable && name !== shown}
                  onClick={() => reachable && setSelected(name)}
                >
                  {label}
                  {isDone && <span className="sr-only">, {m.done}</span>}
                  {isDone && <span aria-hidden="true">✓</span>}
                </Button>
              </li>
            );
          })}
        </ol>
      </nav>
      <section className="flex flex-col gap-4" data-install-step={shown}>
        <div className="flex flex-col gap-1">
          <p className="text-label text-ink-secondary">{m.stepOf(position, list.length)}</p>
          <h2 ref={heading} tabIndex={-1} className="text-section outline-none">
            {m.steps[shown]}
          </h2>
        </div>
        {shown === "code" && <CodeStep {...step} />}
        {data && shown === "requirements" && <RequirementsStep {...step} data={data} />}
        {data && shown === "store" && <StoreStep {...step} data={data} />}
        {data && shown === "company" && <CompanyStep {...step} data={data} />}
        {data && shown === "appearance" && <AppearanceStep {...step} data={data} />}
        {data && shown === "email" && <EmailStep {...step} data={data} />}
        {data && shown === "content" && <ContentStep {...step} data={data} />}
        {data && shown === "finalize" && (
          <FinalizeStep {...step} data={data} onFinished={() => setFinished(true)} />
        )}
      </section>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-title">{m.title}</h1>
        <p className="text-body text-ink-secondary">{m.intro}</p>
      </header>
      {children}
    </main>
  );
}

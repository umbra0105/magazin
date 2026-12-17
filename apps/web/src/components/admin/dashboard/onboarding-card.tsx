import Link from "next/link";
import type { OnboardingStatus, OnboardingView } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { ONBOARDING_HREFS } from "@/lib/onboarding";
import { getMessages } from "@/messages";
import { ConfirmAppKeyButton, HideOnboardingButton } from "./onboarding-controls";

const m = getMessages().admin.onboarding;

const TONE: Record<OnboardingStatus, "success" | "neutral" | "warning"> = {
  done: "success",
  todo: "neutral",
  unknown: "warning",
};

/**
 * «Primii pași» în Panou (docs/17 §4, 14): card plat pe `--surface-subtle`, cu pașii ca listă; fiecare pas are starea scrisă
 * (nu doar culoare), o propoziție despre de ce contează și o legătură spre ecranul lui. Doar pașii pe care utilizatorul are voie
 * să îi vadă ajung aici (decide `evaluateOnboarding`); nicio valoare, doar stări.
 */
export function OnboardingCard({ view }: { view: OnboardingView }) {
  if (!view.show) return null;
  const required = view.steps.filter((step) => step.required);
  const done = required.filter((step) => step.status === "done").length;
  return (
    <section
      aria-labelledby="onboarding-heading"
      data-onboarding
      className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="onboarding-heading" className="text-section">
          {m.heading}
        </h2>
        <p className="text-body text-ink-secondary">{m.description}</p>
        <p className="text-label text-ink-secondary" data-onboarding-progress>
          {m.progress(done, required.length)}
        </p>
      </div>
      <ol className="flex flex-col">
        {view.steps.map((step) => {
          const text = m.steps[step.id];
          const href = ONBOARDING_HREFS[step.id];
          return (
            <li
              key={step.id}
              data-onboarding-step={step.id}
              data-status={step.status}
              className="flex flex-col gap-2 border-t border-line-subtle py-3 first:border-t-0 sm:flex-row sm:items-start sm:gap-4"
            >
              <div className="flex flex-wrap items-center gap-1 sm:w-44 sm:shrink-0">
                <Badge variant={TONE[step.status]} dot>
                  {m.status[step.status]}
                </Badge>
                {step.required ? null : <Badge variant="info">{m.optional}</Badge>}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {href ? (
                  <Link
                    href={href}
                    aria-label={m.openScreen(text.title)}
                    className="inline-flex min-h-11 w-fit items-center rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:min-h-0"
                  >
                    {text.title}
                  </Link>
                ) : (
                  <span className="font-medium">{text.title}</span>
                )}
                <p className="text-label text-ink-secondary">{text.why}</p>
              </div>
              {step.id === "appKey" && step.status !== "done" ? <ConfirmAppKeyButton /> : null}
            </li>
          );
        })}
      </ol>
      {view.isOwner ? (
        <div className="flex justify-end">
          <HideOnboardingButton />
        </div>
      ) : null}
    </section>
  );
}

"use client";

import { useRef, useState } from "react";
import { Button, Dialog, FileInput, Label, Section } from "@ecom/ui";
import type { PackagePlan } from "@ecom/core";
import { getMessages } from "@/messages";

const t = getMessages().admin.appearance.package;
const theme = getMessages().admin.appearance.theme;

const THEME_FIELDS: Record<string, string> = {
  logoMediaId: theme.logo,
  logoOnDarkMediaId: theme.logoOnDark,
  headerCtaLabel: theme.headerCtaLabel,
  headerCtaHref: theme.headerCtaHref,
  footerIntro: theme.footerIntro,
  footerNavTitle: theme.footerNavTitle,
  footerInfoTitle: theme.footerInfoTitle,
  footerLegalTitle: theme.footerLegalTitle,
};

interface Failure {
  message: string;
  problems: readonly string[];
}

function failureOf(status: number, body: { message?: string; problems?: string[] }): Failure {
  if (body.message) return { message: body.message, problems: body.problems ?? [] };
  const message =
    status === 413
      ? t.errors.tooLarge
      : status === 401 || status === 403
        ? t.errors.forbidden
        : status === 429
          ? t.errors.rateLimited
          : t.errors.failed;
  return { message, problems: [] };
}

function List({ title, items }: { title: string; items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="font-medium">{title}</h4>
      <ul className="list-disc pl-5">
        {items.map((item, index) => (
          <li key={`${index}-${item}`}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function Plan({ plan }: { plan: PackagePlan }) {
  const home = plan.pages.find((page) => page.home);
  const pages = (action: "create" | "keep") =>
    plan.pages.filter((page) => !page.home && page.action === action).map((page) => page.title);
  const works = (action: "create" | "keep") =>
    plan.works.filter((work) => work.action === action).map((work) => work.title);
  return (
    <div className="flex flex-col gap-3 text-body">
      <h3 className="font-semibold">{t.planTitle(plan.name)}</h3>
      {home && <p>{home.action === "keep" ? t.homeKeep : t.homeDraft}</p>}
      <List title={t.newPages} items={pages("create")} />
      <List title={t.keptPages} items={pages("keep")} />
      <List title={t.newWorks} items={works("create")} />
      <List title={t.keptWorks} items={works("keep")} />
      <List
        title={t.newTypes}
        items={plan.workTypes.filter((type) => type.action === "create").map((type) => type.name)}
      />
      <List
        title={t.menus}
        items={plan.menus
          .filter((menu) => menu.add.length > 0)
          .map((menu) => `${t.menuNames[menu.key]}: ${menu.add.join(", ")}`)}
      />
      <List title={t.theme} items={plan.theme.map((field) => THEME_FIELDS[field] ?? field)} />
      <p>{t.images(plan.images.upload)}</p>
      {plan.portfolioOff && <p className="font-medium">{t.portfolioOff}</p>}
    </div>
  );
}

const changes = (plan: PackagePlan): boolean =>
  plan.pages.some((page) => page.action !== "keep") ||
  plan.works.some((work) => work.action === "create") ||
  plan.workTypes.some((type) => type.action === "create") ||
  plan.menus.some((menu) => menu.add.length > 0) ||
  plan.theme.length > 0;

/**
 * «Încarcă un pachet de conținut»: fișierul se verifică întâi (nimic nu se scrie), se arată ce se va întâmpla, apoi se
 * confirmă. După încărcare pagina se reîncarcă, ca formularul de aspect să nu păstreze valorile vechi ale temei.
 */
export function ContentPackageCard({ done }: { done: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<PackagePlan | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<"check" | "apply" | null>(null);
  const [confirming, setConfirming] = useState(false);

  const send = async (step: "check" | "apply") => {
    const file = input.current?.files?.[0];
    if (!file) {
      setFailure({ message: t.noFile, problems: [] });
      input.current?.focus();
      return;
    }
    setBusy(step);
    setFailure(null);
    try {
      const response = await fetch(`/api/admin/content-package?step=${step}`, {
        method: "POST",
        body: file,
        headers: { "Content-Type": "application/zip" },
      });
      const body = (await response.json().catch(() => ({}))) as {
        plan?: PackagePlan;
        message?: string;
        problems?: string[];
      };
      if (!response.ok || !body.plan) {
        setPlan(null);
        setFailure(failureOf(response.status, body));
      } else if (step === "apply") {
        window.location.assign(`${window.location.pathname}?pachet=incarcat`);
        return;
      } else {
        setPlan(body.plan);
      }
    } catch {
      setFailure({ message: t.errors.failed, problems: [] });
    }
    setBusy(null);
  };

  return (
    <Section id="content-package" title={t.title} description={t.help}>
      <div className="flex flex-col gap-4">
        <p className="text-body">{t.rules}</p>
        {done && (
          <p role="status" className="text-body font-medium">
            {t.done}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="content-package">{t.file}</Label>
          <FileInput
            id="content-package"
            ref={input}
            accept=".zip,application/zip"
            buttonLabel={t.chooseFile}
            onFilesChange={() => {
              setPlan(null);
              setFailure(null);
            }}
          />
        </div>
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null}
            onClick={() => void send("check")}
          >
            {busy === "check" ? t.checking : t.check}
          </Button>
        </div>
        <div role="alert" className="text-body">
          {failure && (
            <>
              <p className="font-medium">{failure.message}</p>
              <ul className="list-disc pl-5">
                {failure.problems.map((problem, index) => (
                  <li key={`${index}-${problem}`}>{problem}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        {plan && <Plan plan={plan} />}
        {plan && !changes(plan) && <p className="text-body font-medium">{t.nothing}</p>}
        {plan && changes(plan) && (
          <div>
            <Button type="button" disabled={busy !== null} onClick={() => setConfirming(true)}>
              {busy === "apply" ? t.applying : t.apply}
            </Button>
          </div>
        )}
      </div>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t.confirmTitle}
        closeLabel={t.close}
        className="max-w-lg"
      >
        <div className="flex flex-col gap-4">
          <p className="text-body">{t.confirmBody}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              {t.cancel}
            </Button>
            <Button
              type="button"
              onClick={() => {
                setConfirming(false);
                void send("apply");
              }}
            >
              {t.confirm}
            </Button>
          </div>
        </div>
      </Dialog>
    </Section>
  );
}

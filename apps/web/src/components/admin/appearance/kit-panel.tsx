"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { KitTextsId } from "@ecom/core";
import { Button, Dialog, Input, Label, Section, Textarea } from "@ecom/ui";
import {
  applyKit,
  deactivateKit,
  saveKitSettings,
} from "@/app/(admin)/admin/setari/aspect/kit-actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.appearance.kit;

export interface KitPanelValues {
  serviceArea: string;
  quoteLabel: string;
  shopTitle: string;
  shopDescription: string;
}

export interface KitPanelProps {
  kit: { id: string; name: string; description: string };
  active: boolean;
  texts: { id: KitTextsId; name: string; description: string; pages: string[] }[];
  values: KitPanelValues;
}

/** Alegerea aspectului (kitului), separat de textele de pornire, cu confirmare înainte de orice scriere. */
export function KitPanel({ kit, active, texts, values }: KitPanelProps) {
  const router = useRouter();
  const [textsId, setTextsId] = useState<KitTextsId>(texts[0]!.id);
  const [publishHome, setPublishHome] = useState(false);
  const [replaceMenu, setReplaceMenu] = useState(false);
  const [dialog, setDialog] = useState<"apply" | "off" | null>(null);
  const [form, setForm] = useState(values);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  const chosen = texts.find((entry) => entry.id === textsId)!;

  const run = (work: () => Promise<string | null>) => {
    setDialog(null);
    setStatus("");
    setProblem("");
    start(async () => {
      try {
        const message = await work();
        if (message === null) return setProblem(m.failed);
        setStatus(message);
        router.refresh();
      } catch {
        setProblem(m.failed);
      }
    });
  };

  const apply = () =>
    run(async () => {
      const response = await applyKit({ kitId: kit.id, textsId, publishHome, replaceMenu });
      if (!response.ok) return null;
      const { pagesCreated, pagesSkipped, menuReplaced, homePublished } = response.result;
      return m.applied(pagesCreated.length, pagesSkipped.length, menuReplaced, homePublished);
    });
  const off = () => run(async () => ((await deactivateKit({})).ok ? m.deactivated : null));
  const save = () => run(async () => ((await saveKitSettings(form)).ok ? m.saved : null));

  const field = (name: keyof KitPanelValues, max: number, long = false) => {
    const Control = long ? Textarea : Input;
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`kit-${name}`}>{m.fields[name]}</Label>
        <Control
          id={`kit-${name}`}
          value={form[name]}
          maxLength={max}
          aria-describedby={`kit-${name}-hint`}
          onChange={(event: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) =>
            setForm((current) => ({ ...current, [name]: event.target.value }))
          }
        />
        <p id={`kit-${name}-hint`} className="text-label text-ink-secondary">
          {m.hints[name]}
        </p>
      </div>
    );
  };

  return (
    <Section id="kit" title={m.title} description={m.help}>
      <div className="flex max-w-3xl flex-col gap-4" data-kit-panel>
        <div className="rounded-lg border border-line-subtle p-3">
          <p className="font-semibold">{active ? m.activeName(kit.name) : kit.name}</p>
          <p className="text-label text-ink-secondary">{kit.description}</p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{m.texts}</legend>
          {texts.map((entry) => (
            <label key={entry.id} className="flex min-h-11 items-start gap-2">
              <input
                type="radio"
                name="kit-texts"
                className="mt-1 size-4 accent-brand"
                checked={textsId === entry.id}
                onChange={() => setTextsId(entry.id)}
              />
              <span>
                <span className="block">{entry.name}</span>
                <span className="block text-label text-ink-secondary">{entry.description}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-4"
            checked={publishHome}
            onChange={(event) => setPublishHome(event.target.checked)}
          />
          <span>{m.publishHome}</span>
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-4"
            checked={replaceMenu}
            onChange={(event) => setReplaceMenu(event.target.checked)}
          />
          <span>{m.replaceMenu}</span>
        </label>

        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={pending} onClick={() => setDialog("apply")}>
            {active ? m.applyAgain : m.apply}
          </Button>
          {active ? (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setDialog("off")}
            >
              {m.deactivate}
            </Button>
          ) : null}
        </div>
        <p role="status" className="min-h-5 text-body">
          {status}
        </p>
        {problem ? (
          <p role="alert" className="text-body text-tone-problem-fg">
            {problem}
          </p>
        ) : null}

        {active ? (
          <form
            noValidate
            className="flex flex-col gap-4"
            data-kit-settings
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <h3 className="font-semibold">{m.settingsTitle}</h3>
            {field("quoteLabel", 30)}
            {field("serviceArea", 300, true)}
            {field("shopTitle", 120)}
            {field("shopDescription", 300, true)}
            <Button type="submit" variant="outline" className="self-start" disabled={pending}>
              {m.save}
            </Button>
          </form>
        ) : null}
      </div>

      <Dialog
        open={dialog === "apply"}
        onClose={() => setDialog(null)}
        title={m.confirmTitle(kit.name, chosen.name)}
        description={m.confirmIntro}
        closeLabel={m.close}
      >
        <ul className="mb-4 flex list-disc flex-col gap-1 pl-5 text-body" data-kit-changes>
          <li>{m.changes.look}</li>
          <li>{publishHome ? m.changes.homePublished : m.changes.homeDraft}</li>
          <li>{m.changes.pages(chosen.pages.join(", "))}</li>
          <li>{replaceMenu ? m.changes.menuReplaced : m.changes.menuKept}</li>
          <li>{m.changes.unsaved}</li>
        </ul>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setDialog(null)}>
            {m.cancel}
          </Button>
          <Button type="button" onClick={apply}>
            {m.confirm}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={dialog === "off"}
        onClose={() => setDialog(null)}
        title={m.offTitle}
        description={m.offBody}
        closeLabel={m.close}
      >
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setDialog(null)}>
            {m.cancel}
          </Button>
          <Button type="button" onClick={off}>
            {m.offConfirm}
          </Button>
        </div>
      </Dialog>
    </Section>
  );
}

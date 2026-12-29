"use client";

import Link from "next/link";
import { useState } from "react";
import type { ChromeField, ChromeValues } from "@ecom/core";
import { Button, Input, Label, Textarea } from "@ecom/ui";
import { ThemeLogoField } from "@/components/admin/appearance/theme-logo-field";
import { getMessages } from "@/messages";

const m = getMessages().admin.storeEditor;

const TEXT_FIELDS = [
  ["tagline", 200, false],
  ["headerCtaLabel", 40, true],
  ["headerCtaHref", 500, true],
  ["footerIntro", 400, true],
  ["footerNavTitle", 40, true],
  ["footerInfoTitle", 40, true],
  ["footerLegalTitle", 40, true],
] as const satisfies readonly (readonly [ChromeField, number, boolean])[];

const LINKS = [
  ["appearance", "/admin/setari/aspect"],
  ["categories", "/admin/produse/categorii"],
  ["company", "/admin/setari/firma"],
  ["legal", "/admin/continut/pagini-legale"],
  ["email", "/admin/comenzi/sabloane-email"],
  ["pages", "/admin/editor"],
] as const;

/** Logo-urile, sloganul și textele temei: aceleași setări ca în «Aspect», puse întâi în ciornă. */
export function ChromePanel({
  values,
  theme,
  thumbs,
  canWrite,
  canPickMedia,
  busy,
  error,
  onApply,
  onDirty,
}: {
  values: ChromeValues;
  theme: keyof typeof m.themes;
  thumbs: Readonly<Record<string, string>>;
  canWrite: boolean;
  canPickMedia: boolean;
  busy: boolean;
  error: { field: string; message: string } | null;
  onApply: (field: ChromeField, value: string | null) => Promise<boolean>;
  onDirty: (field: ChromeField, dirty: boolean) => void;
}) {
  const [typed, setTyped] = useState<Partial<Record<ChromeField, string>>>({});
  const set = (field: ChromeField, value: string) => {
    setTyped((current) => ({ ...current, [field]: value }));
    onDirty(field, value !== (values[field] ?? ""));
  };
  const apply = (field: ChromeField, value: string | null) =>
    void onApply(field, value).then((ok) => {
      if (!ok) return;
      setTyped((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
      onDirty(field, false);
    });

  return (
    <div data-chrome-panel className="flex flex-col gap-4">
      <p className="text-label text-ink-secondary">{m.chromeHelp(m.themes[theme])}</p>
      {canWrite ? null : <p className="text-body">{m.needsSettings}</p>}
      {(["logoMediaId", "logoOnDarkMediaId"] as const).map((field) => (
        <div key={field} data-chrome-field={field} className="flex flex-col gap-1">
          <ThemeLogoField
            label={m.fields[field]}
            mediaId={values[field]}
            thumbs={thumbs}
            canPick={canWrite && canPickMedia}
            dark={field === "logoOnDarkMediaId"}
            onChange={(mediaId) => apply(field, mediaId)}
          />
          <p className="text-label text-ink-secondary">
            {field === "logoMediaId" ? m.logoDefaultHelp : m.onlyStone}
          </p>
          {error?.field === field ? (
            <p role="alert" className="text-label text-tone-problem-fg">
              {error.message}
            </p>
          ) : null}
        </div>
      ))}
      {TEXT_FIELDS.map(([field, max, stoneOnly]) => {
        const value = typed[field] ?? values[field] ?? "";
        const changed = value !== (values[field] ?? "");
        const Control = field === "footerIntro" ? Textarea : Input;
        return (
          <div key={field} data-chrome-field={field} className="flex flex-col gap-1">
            <Label htmlFor={`chrome-${field}`}>{m.fields[field]}</Label>
            <Control
              id={`chrome-${field}`}
              value={value}
              maxLength={max}
              readOnly={!canWrite}
              aria-invalid={error?.field === field ? true : undefined}
              onChange={(event: { target: { value: string } }) => set(field, event.target.value)}
            />
            {stoneOnly ? <p className="text-label text-ink-secondary">{m.onlyStone}</p> : null}
            {error?.field === field ? (
              <p role="alert" className="text-label text-tone-problem-fg">
                {error.message}
              </p>
            ) : null}
            {canWrite && changed ? (
              <div>
                <Button
                  type="button"
                  disabled={busy}
                  aria-label={m.applyNamed(m.fields[field])}
                  onClick={() => apply(field, value)}
                >
                  {m.apply}
                </Button>
              </div>
            ) : null}
          </div>
        );
      })}
      <div className="flex flex-col gap-1">
        <h2 className="text-section">{m.linksTitle}</h2>
        <ul className="flex flex-col">
          {LINKS.map(([name, href]) => (
            <li key={name}>
              <Link
                href={href}
                className="inline-flex min-h-11 items-center rounded-sm text-body text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {m.links[name]}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

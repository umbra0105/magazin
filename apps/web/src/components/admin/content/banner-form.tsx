"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { Badge, Button, Input, Label, SaveBar, Select, Textarea, buttonVariants } from "@ecom/ui";
import type { AnnouncementTone, BannerPlacement, BannerStatus } from "@ecom/core";
import {
  createBanner,
  deleteBanner,
  saveBanner,
  setBannerActive,
} from "@/app/(admin)/admin/continut/bannere/actions";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";
import { BANNER_STATUS_VARIANT } from "./banner-list";
import { ConfirmDialog } from "./confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "./field-error";
import { ImageField } from "./image-field";

const m = getMessages().admin.banners;
const common = getMessages().admin.content.editor;

const LIST = "/admin/continut/bannere";

export interface BannerValues {
  name: string;
  placement: BannerPlacement;
  title: string;
  text: string;
  href: string;
  tone: AnnouncementTone;
  startsAt: string;
  endsAt: string;
  priority: string;
  imageMediaId: string | null;
  imageMobileMediaId: string | null;
  imageAlt: string;
}

export interface BannerFormProps {
  /** Lipsă = banner nou. */
  banner?: { id: string; name: string; status: BannerStatus; isActive: boolean };
  initial: BannerValues;
  placements: readonly BannerPlacement[];
  tones: readonly AnnouncementTone[];
  timeZone: string;
  thumbs: Readonly<Record<string, string>>;
  canWrite: boolean;
  canPickMedia: boolean;
}

export function BannerForm(props: BannerFormProps) {
  return (
    <UnsavedChangesProvider message={m.form.leaveWarning}>
      <Form {...props} />
    </UnsavedChangesProvider>
  );
}

function Form({
  banner,
  initial,
  placements,
  tones,
  timeZone,
  thumbs: initialThumbs,
  canWrite,
  canPickMedia,
}: BannerFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [isActive, setIsActive] = useState(banner?.isActive ?? true);
  const [thumbs, setThumbs] = useState(initialThumbs);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const current = JSON.stringify(values);
  const dirty = current !== saved;
  useDirtyFlag("banner", dirty);
  const announcement = values.placement === "announcement";

  const patch = (change: Partial<BannerValues>) =>
    setValues((before) => ({ ...before, ...change }));

  /** Câmpurile care nu țin de locul ales nu se trimit. */
  const payload = () => ({
    ...values,
    title: announcement ? "" : values.title,
    imageMediaId: announcement ? null : values.imageMediaId,
    imageMobileMediaId: announcement ? null : values.imageMobileMediaId,
    imageAlt: announcement ? "" : values.imageAlt,
    isActive,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    setStatus(null);
    startTransition(async () => {
      try {
        const result = banner
          ? await saveBanner({ id: banner.id, ...payload() })
          : await createBanner(payload());
        if (result.ok) {
          setErrors({});
          setSaved(current);
          if (!banner && "id" in result) {
            router.push(`${LIST}/${result.id}`);
            return;
          }
          setStatus(m.form.saved);
          router.refresh();
          return;
        }
        setErrors(result.fields ?? {});
        setProblem(result.message ?? m.errors.generic);
        focusFirstError(formRef.current);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const act = (
    action: () => Promise<{ ok: true } | { ok: false; message?: string }>,
    done: () => void,
  ) => {
    setProblem(null);
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) return setProblem(result.message ?? m.errors.generic);
        done();
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const toggle = () => {
    if (!banner) return;
    const next = !isActive;
    act(
      () => setBannerActive({ id: banner.id, isActive: next }),
      () => {
        setIsActive(next);
        setStatus(next ? m.live.activated(banner.name) : m.live.deactivated(banner.name));
        router.refresh();
      },
    );
  };

  const remove = () => {
    setConfirming(false);
    if (!banner) return;
    act(
      () => deleteBanner({ id: banner.id }),
      () => {
        setSaved(current);
        router.push(LIST);
      },
    );
  };

  const textInput = (
    name: "name" | "title" | "href" | "priority" | "startsAt" | "endsAt" | "imageAlt",
    label: string,
    options: { help?: string; max: number; placeholder?: string; numeric?: boolean },
  ) => (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={`banner-${name}`}>{label}</Label>
      <Input
        id={`banner-${name}`}
        value={values[name]}
        maxLength={options.max}
        autoComplete="off"
        {...(options.placeholder && { placeholder: options.placeholder })}
        {...(options.numeric && { inputMode: "numeric" as const })}
        onChange={(event) => patch({ [name]: event.target.value })}
        {...errorProps(errors, name, options.help ? `banner-${name}-help` : undefined)}
      />
      {options.help ? (
        <p id={`banner-${name}-help`} className="text-label text-ink-secondary">
          {options.help}
        </p>
      ) : null}
      <FieldError errors={errors} path={name} />
    </div>
  );

  const image = (name: "imageMediaId" | "imageMobileMediaId", label: string) => (
    <ImageField
      label={label}
      mediaId={values[name]}
      thumb={values[name] ? thumbs[values[name]] : undefined}
      canPick={canPickMedia && canWrite}
      onPick={(mediaId, info) => {
        patch({ [name]: mediaId });
        if (!mediaId || !info) return;
        if (info.thumb) setThumbs((before) => ({ ...before, [mediaId]: info.thumb as string }));
        // textul alternativ din bibliotecă, dacă administratorul n-a scris altul
        if (name === "imageMediaId" && info.alt) {
          setValues((before) => (before.imageAlt ? before : { ...before, imageAlt: info.alt }));
        }
      }}
      error={<FieldError errors={errors} path={name} />}
      groupProps={errorProps(errors, name)}
    />
  );

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          href={LIST}
          className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.form.back}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words text-title">{banner?.name ?? m.form.createTitle}</h1>
          {banner ? (
            <Badge variant={BANNER_STATUS_VARIANT[banner.status]} data-banner-status>
              {m.status[banner.status]}
            </Badge>
          ) : null}
        </div>
        {!canWrite ? (
          <p className="rounded-lg bg-surface-subtle p-3 text-body">{m.readOnly}</p>
        ) : null}
        {banner && canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={toggle}>
              {isActive ? m.deactivate : m.activate}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => setConfirming(true)}
            >
              {m.delete.button}
            </Button>
          </div>
        ) : null}
      </header>

      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
        <UntilActive>
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              {textInput("name", m.form.name, { max: 80, help: m.form.nameHelp })}
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="banner-placement">{m.form.placement}</Label>
                <Select
                  id="banner-placement"
                  value={values.placement}
                  onChange={(event) => patch({ placement: event.target.value as BannerPlacement })}
                  {...errorProps(errors, "placement")}
                >
                  {placements.map((placement) => (
                    <option key={placement} value={placement}>
                      {m.placements[placement]}
                    </option>
                  ))}
                </Select>
                <FieldError errors={errors} path="placement" />
              </div>
            </div>
            {announcement ? null : textInput("title", m.form.title, { max: 120 })}
            <div className="flex flex-col gap-1">
              <Label htmlFor="banner-text">
                {announcement ? m.form.announcementText : m.form.text}
              </Label>
              <Textarea
                id="banner-text"
                rows={3}
                maxLength={announcement ? 200 : 300}
                value={values.text}
                onChange={(event) => patch({ text: event.target.value })}
                {...errorProps(errors, "text")}
              />
              <FieldError errors={errors} path="text" />
            </div>
            {announcement ? (
              <div className="flex flex-col gap-1">
                <Label htmlFor="banner-tone">{m.form.tone}</Label>
                <Select
                  id="banner-tone"
                  value={values.tone}
                  onChange={(event) => patch({ tone: event.target.value as AnnouncementTone })}
                >
                  {tones.map((tone) => (
                    <option key={tone} value={tone}>
                      {m.form.tones[tone]}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            {textInput("href", m.form.href, { max: 300, help: m.form.hrefHelp })}
            {announcement ? (
              <FieldError errors={errors} path="imageMediaId" />
            ) : (
              <div className="flex flex-col gap-4 rounded-lg bg-surface-subtle p-3">
                {image("imageMediaId", m.form.image)}
                {image("imageMobileMediaId", m.form.mobileImage)}
                {textInput("imageAlt", m.form.imageAlt, { max: 160, help: m.form.imageAltHelp })}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {textInput("startsAt", m.form.startsAt, {
                max: 40,
                placeholder: m.form.datePlaceholder,
                help: m.form.startsHelp(timeZone),
              })}
              {textInput("endsAt", m.form.endsAt, {
                max: 40,
                placeholder: m.form.datePlaceholder,
                help: m.form.endsHelp,
              })}
            </div>
            {textInput("priority", m.form.priority, {
              max: 4,
              numeric: true,
              help: m.form.priorityHelp,
            })}
            {banner ? null : (
              <label className="flex min-h-(--control-h) items-center gap-2 text-body">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={isActive}
                  onChange={(event) => setIsActive(event.target.checked)}
                />
                {m.form.active}
              </label>
            )}
          </fieldset>
          {banner ? (
            <SaveBar
              pending={pending}
              canSave={canWrite}
              dirty={dirty}
              status={status}
              problem={problem}
              labels={{ save: m.form.save, saving: m.form.saving, unsavedMark: m.form.unsavedMark }}
            />
          ) : (
            <>
              {problem ? (
                <p
                  role="alert"
                  data-problem
                  className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
                >
                  {problem}
                </p>
              ) : null}
              <div className="flex flex-wrap justify-end gap-2">
                <Link href={LIST} className={buttonVariants({ variant: "outline" })}>
                  {m.form.cancel}
                </Link>
                <Button type="submit" disabled={pending}>
                  {pending ? m.form.creating : m.form.create}
                </Button>
              </div>
            </>
          )}
        </UntilActive>
      </form>

      <ConfirmDialog
        open={confirming}
        title={m.delete.title}
        text={banner ? m.delete.text(banner.name) : ""}
        confirmLabel={m.delete.confirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setConfirming(false)}
        onConfirm={remove}
      />
    </div>
  );
}

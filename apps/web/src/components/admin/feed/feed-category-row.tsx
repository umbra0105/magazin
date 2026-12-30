"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button, Input } from "@ecom/ui";
import { saveFeedMappingAction } from "@/app/(admin)/admin/marketing/feed-merchant/actions";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.feed.categories;

/**
 * Câmpul corespondenței unei categorii (docs/17 §13c): valoarea proprie, «Salvează» și «Șterge corespondența». Fără validare
 * nativă a browserului: serverul validează, iar eroarea apare sub câmp, cu focus pe el. Fără drept de scriere, câmpul e dezactivat.
 */
export function FeedCategoryRow({
  categoryId,
  name,
  own,
  inherited,
  canSave,
}: {
  categoryId: string;
  name: string;
  own: string | null;
  inherited: string | null;
  canSave: boolean;
}) {
  const router = useRouter();
  const base = useId();
  const [value, setValue] = useState(own ?? "");
  const [saved, setSaved] = useState(own ?? "");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const send = (next: string | null) => {
    setError(null);
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await saveFeedMappingAction({ categoryId, googleCategory: next });
        if (!result.ok) {
          setError(m.errors[result.code] ?? m.errors["generic"] ?? "");
          document.getElementById(`${base}-field`)?.focus();
          return;
        }
        setSaved(next ?? "");
        if (next === null) setValue("");
        setStatus(m.saved);
        router.refresh();
      } catch {
        setError(m.errors["generic"] ?? "");
      }
    });
  };

  const dirty = value.trim() !== saved;
  return (
    <form
      noValidate
      className="flex flex-col gap-1"
      data-feed-category={categoryId}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave || pending) return;
        send(value.trim() === "" ? null : value);
      }}
    >
      <UntilActive>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={`${base}-field`}
            aria-label={m.field(name)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${base}-note`}
            autoComplete="off"
            disabled={!canSave}
            placeholder={inherited ?? m.placeholder}
            value={value}
            maxLength={250}
            onChange={(event) => {
              setStatus(null);
              setValue(event.target.value);
            }}
            className="min-w-0 flex-1 sm:max-w-md"
          />
          {canSave ? (
            <>
              <Button type="submit" variant="outline" size="sm" disabled={pending || !dirty}>
                {pending ? m.saving : m.save}
              </Button>
              {saved !== "" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => send(null)}
                >
                  {m.clear}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
        <p
          id={`${base}-note`}
          role={error ? "alert" : "status"}
          className={error ? "text-label text-tone-problem-fg" : "text-label text-ink-secondary"}
        >
          {error ?? status ?? (saved === "" && inherited ? m.inherited(inherited) : "")}
        </p>
      </UntilActive>
    </form>
  );
}

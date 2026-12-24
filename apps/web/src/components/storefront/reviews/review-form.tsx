"use client";

import { Star } from "lucide-react";
import Link from "@/components/store-link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { StoreButton, cn } from "@ecom/ui";
import { REVIEW_TITLE_MAX } from "@ecom/shared/review-constants";
import { editReviewAction, submitReviewAction } from "@/app/(storefront)/cont/recenzii/actions";
import { FIELD, Field, TEXTAREA } from "@/components/storefront/checkout/fields";
import { getStoreMessages } from "@/messages/store";
import { navigateTo } from "@/lib/sensitive-path";
import { UntilActive } from "@/components/until-active";

const m = getStoreMessages().reviews.form;

type Errors = Partial<Record<"rating" | "title" | "body", string>>;
const ORDER = ["rating", "title", "body"] as const;

export interface ReviewFormProps {
  mode: { kind: "new"; productId: string } | { kind: "edit"; id: string };
  productTitle: string;
  initial: { rating: number; title: string; body: string; displayChoice: "initial" | "anonymous" };
  limits: { bodyMin: number; bodyMax: number };
  /** «Maria P.»: cum apare numele cu alegerea implicită (calculat pe server din numele din cont). */
  namePreview: string;
}

/**
 * Formularul de recenzie (Faza 17b). Fără validare nativă: mesaje proprii în română, focus pe primul câmp greșit; serverul
 * validează din nou tot. Stelele sunt un grup real de butoane radio (tastatură: săgețile). Clientul nu poate trimite insigna,
 * comanda sau starea: formularul nici nu le are.
 */
export function ReviewForm({ mode, productTitle, initial, limits, namePreview }: ReviewFormProps) {
  const base = useId();
  const router = useRouter();
  const [rating, setRating] = useState(initial.rating);
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [choice, setChoice] = useState(initial.displayChoice);
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const id = (name: string) => `${base}-${name}`;
  const bodyLength = Array.from(body).length;
  const editing = mode.kind === "edit";

  const fail = (found: Errors, general: string | null = null) => {
    setErrors(found);
    setProblem(general);
    const first = ORDER.find((name) => found[name]);
    if (first) {
      window.requestAnimationFrame(() => {
        const target =
          first === "rating"
            ? document.querySelector<HTMLInputElement>(`input[name="${id("rating")}"]`)
            : document.getElementById(id(first));
        target?.focus();
      });
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const found: Errors = {};
    if (rating < 1 || rating > 5) found.rating = m.fieldErrors.rating;
    if (Array.from(title.trim()).length > REVIEW_TITLE_MAX) found.title = m.fieldErrors.title;
    const trimmed = Array.from(body.trim()).length;
    if (trimmed < limits.bodyMin || trimmed > limits.bodyMax) {
      found.body = m.fieldErrors.body(limits.bodyMin, limits.bodyMax);
    }
    if (Object.keys(found).length > 0) return fail(found);
    setErrors({});
    setProblem(null);
    setSending(true);
    try {
      const payload = { rating, title, body, displayChoice: choice };
      const result =
        mode.kind === "new"
          ? await submitReviewAction({ productId: mode.productId, ...payload })
          : await editReviewAction({ id: mode.id, ...payload });
      if (result.ok) {
        navigateTo(router, `/cont/recenzii?rezultat=${editing ? "editata" : "noua"}`);
        return;
      }
      setSending(false);
      if (result.code === "VALIDATION" && result.fields) {
        const server: Errors = {};
        if (result.fields["rating"]) server.rating = m.fieldErrors.rating;
        if (result.fields["title"]) server.title = m.fieldErrors.title;
        if (result.fields["body"]) server.body = m.fieldErrors.body(limits.bodyMin, limits.bodyMax);
        return fail(server);
      }
      fail({}, m.errors[result.code] ?? m.errors["generic"] ?? "");
    } catch {
      setSending(false);
      fail({}, m.errors["generic"] ?? "");
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex max-w-2xl flex-col gap-6" data-review-form>
      <UntilActive>
        <p className="text-ink-secondary">{m.forProduct(productTitle)}</p>
        {editing ? (
          <p role="note" className="rounded-card bg-card p-3 text-sm">
            {m.editNote}
          </p>
        ) : (
          <p className="text-sm text-ink-secondary">{m.howItWorks}</p>
        )}
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={errors.rating ? id("rating-error") : undefined}
        >
          <legend className="text-sm font-medium">{m.ratingGroup}</legend>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((value) => (
              <label
                key={value}
                className="relative inline-flex size-11 cursor-pointer items-center justify-center"
              >
                <input
                  type="radio"
                  name={id("rating")}
                  value={value}
                  checked={rating === value}
                  onChange={() => setRating(value)}
                  aria-label={m.star(value)}
                  className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                />
                <Star
                  aria-hidden="true"
                  className={cn(
                    "size-8 rounded peer-focus-visible:ring-2 peer-focus-visible:ring-brand",
                    value <= rating ? "fill-current text-brand" : "text-line-control",
                  )}
                />
              </label>
            ))}
            <span aria-live="polite" className="ml-2 text-sm tabular-nums text-ink-secondary">
              {rating > 0 ? m.star(rating) : ""}
            </span>
          </div>
          {errors.rating ? (
            <p id={id("rating-error")} role="alert" className="text-sm text-tone-problem-fg">
              {errors.rating}
            </p>
          ) : null}
        </fieldset>
        <Field id={id("title")} label={m.titleLabel} error={errors.title}>
          {(props) => (
            <input
              {...props}
              className={FIELD}
              value={title}
              maxLength={REVIEW_TITLE_MAX}
              autoComplete="off"
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        <Field
          id={id("body")}
          label={m.bodyLabel}
          help={m.bodyHelp(limits.bodyMin, limits.bodyMax)}
          error={errors.body}
        >
          {(props) => (
            <>
              <textarea
                {...props}
                className={TEXTAREA}
                rows={7}
                value={body}
                maxLength={limits.bodyMax + 200}
                onChange={(event) => setBody(event.target.value)}
              />
              <p
                aria-live="polite"
                className={cn(
                  "text-sm tabular-nums",
                  bodyLength > limits.bodyMax ? "text-tone-problem-fg" : "text-ink-secondary",
                )}
              >
                {m.counter(bodyLength, limits.bodyMax)}
              </p>
            </>
          )}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{m.displayName}</legend>
          {(["initial", "anonymous"] as const).map((value) => (
            <label key={value} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name={id("display")}
                checked={choice === value}
                onChange={() => setChoice(value)}
                className="size-5 accent-brand"
              />
              {value === "initial"
                ? m.displayChoices.initial(namePreview)
                : m.displayChoices.anonymous}
            </label>
          ))}
        </fieldset>
        {problem ? (
          <p
            role="alert"
            data-problem
            className="rounded-card bg-tone-problem-bg p-3 text-tone-problem-fg"
          >
            {problem}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <StoreButton type="submit" disabled={sending} data-submit-review>
            {sending ? m.sending : editing ? m.save : m.submit}
          </StoreButton>
          <Link
            href="/cont/recenzii"
            className="rounded text-ink-secondary underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {m.cancel}
          </Link>
        </div>
      </UntilActive>
    </form>
  );
}

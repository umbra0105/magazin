"use client";

import { useId, useState } from "react";
import { StoreButton } from "@ecom/ui";
import type { CartCouponDto } from "@/lib/cart-dto";
import { getStoreMessages } from "@/messages/store";
import { FIELD } from "../checkout/fields";

const m = getStoreMessages().storefront.coupon;

/**
 * «Ai un cupon?» (Faza 17a), în coș și în recapitularea comenzii. Codul se verifică doar pe server; aici stă cât îl scrie
 * clientul. Cu un cod deja scris (unul pe comandă) rămân doar starea lui și scoaterea. Nu e un `<form>`: în recapitulare trăiește în formularul de comandă, deci Enter aplică codul fără să-l trimită.
 */
export function CouponField(props: {
  coupon: Pick<CartCouponDto, "code" | "applied" | "statusText"> | null;
  /** Întoarce mesajul refuzului sau `null` la reușită. */
  onApply: (code: string) => Promise<string | null>;
  onRemove: () => Promise<void>;
}) {
  const id = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setPending(true);
    try {
      await work();
    } finally {
      setPending(false);
    }
  };

  const apply = () => {
    if (pending) return;
    const value = code.trim();
    if (value === "") {
      setError(m.empty);
      document.getElementById(id)?.focus();
      return;
    }
    setError(null);
    void run(async () => {
      const problem = await props.onApply(value);
      setError(problem);
      if (problem === null) setCode("");
      else document.getElementById(id)?.focus();
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-2" data-coupon-field>
      {props.coupon ? (
        <div className="flex flex-col items-start gap-2">
          <p
            role="status"
            data-coupon-status={props.coupon.applied ? "applied" : "inactive"}
            className="break-words text-sm font-medium"
          >
            {props.coupon.statusText}
          </p>
          <StoreButton
            type="button"
            variant="secondary"
            disabled={pending}
            data-coupon-remove
            onClick={() => {
              setError(null);
              void run(props.onRemove);
            }}
          >
            {m.remove}
          </StoreButton>
        </div>
      ) : (
        <>
          <label htmlFor={id} className="text-sm font-semibold">
            {m.title}
          </label>
          <div className="flex min-w-0 flex-wrap gap-2">
            <input
              id={id}
              type="text"
              value={code}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder={m.codeLabel}
              aria-label={m.codeLabel}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => {
                setError(null);
                setCode(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                apply();
              }}
              className={`${FIELD} min-w-0 flex-1 basis-40 uppercase placeholder:normal-case`}
            />
            <StoreButton
              type="button"
              variant="secondary"
              onClick={apply}
              disabled={pending}
              data-coupon-apply
            >
              {pending ? m.applying : m.apply}
            </StoreButton>
          </div>
          {error ? (
            <p
              id={`${id}-error`}
              role="alert"
              className="text-sm text-tone-problem-fg"
              data-coupon-error
            >
              {error}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

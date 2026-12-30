"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "@/components/store-link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { legalPath } from "@ecom/shared/legal";
import { Button, Input, PasswordInput } from "@ecom/ui";
import { mergeGuestCartAction } from "@/app/(storefront)/cos/actions";
import { resetCart } from "@/components/storefront/cart/cart-store";
import { authErrorMessage, authPost } from "@/lib/auth-client";
import { getStoreMessages } from "@/messages/store";
import { AuthField, describedBy } from "./auth-field";
import { FormAlert } from "./form-alert";
import { navigateTo } from "@/lib/sensitive-path";
import { UntilActive } from "@/components/until-active";

const m = getStoreMessages().auth;
const MAX_PASSWORD = 128;

export function RegisterForm({
  nextPath,
  minPasswordLength,
  requireEmailVerification,
  loginHref,
  consent,
}: {
  nextPath: string | null;
  minPasswordLength: number;
  requireEmailVerification: boolean;
  loginHref: string;
  /** Acordul valabil acum: textul afișat și versiunea trimisă înapoi serverului. */
  consent: { text: string; version: string; versioned: boolean };
}) {
  const router = useRouter();
  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, m.common.required).max(100),
        email: z.string().trim().min(1, m.common.required).pipe(z.email(m.common.invalidEmail)),
        password: z
          .string()
          .min(minPasswordLength, m.common.passwordMin(minPasswordLength))
          .max(MAX_PASSWORD, m.common.passwordMax(MAX_PASSWORD)),
        acceptTerms: z.boolean().refine((accepted) => accepted, m.register.consentRequired),
      }),
    [minPasswordLength],
  );
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "", acceptTerms: false },
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function onSubmit(values: Values) {
    setFormError(null);
    const result = await authPost("/api/auth/sign-up/email", {
      ...values,
      termsVersion: consent.version,
      callbackURL: "/verificare-email",
    });
    if (!result.ok) {
      setFormError(authErrorMessage(result, "register", m));
      if (result.code === "TERMS_CHANGED") {
        // textul nou vine de la server; acordul se dă din nou, pe el
        setValue("acceptTerms", false);
        router.refresh();
      }
      return;
    }
    if (requireEmailVerification) {
      setCheckEmail(true);
      return;
    }
    // contul e deja autentificat (fără confirmare de email): coșul de oaspete se îmbină ca la autentificare, ca să ajungă cu produsele
    // lui la `next` (de exemplu `/checkout`); o eroare aici nu oprește înregistrarea
    try {
      await mergeGuestCartAction();
    } catch {
      // se reia la prima operație pe coș
    }
    resetCart();
    if (!navigateTo(router, nextPath ?? "/cont", { replace: true })) router.refresh();
  }

  if (checkEmail) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-section">{m.register.checkEmailTitle}</h2>
        <FormAlert tone="success">{m.register.checkEmail}</FormAlert>
        <Link href={loginHref} className="text-body text-link underline-offset-4 hover:underline">
          {m.common.backToLogin}
        </Link>
      </div>
    );
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={handleSubmit(onSubmit)}
      aria-busy={isSubmitting}
      className="flex flex-col gap-4"
    >
      <UntilActive>
        {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}

        <AuthField id="register-name" label={m.common.name} error={errors.name?.message}>
          <Input
            id="register-name"
            autoComplete="name"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describedBy("register-name", { error: !!errors.name })}
            {...register("name")}
          />
        </AuthField>

        <AuthField id="register-email" label={m.common.email} error={errors.email?.message}>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={describedBy("register-email", { error: !!errors.email })}
            {...register("email")}
          />
        </AuthField>

        <AuthField
          id="register-password"
          label={m.common.password}
          hint={m.register.passwordHint(minPasswordLength)}
          error={errors.password?.message}
        >
          <PasswordInput
            id="register-password"
            autoComplete="new-password"
            showLabel={m.common.showPassword}
            hideLabel={m.common.hidePassword}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={describedBy("register-password", {
              hint: true,
              error: !!errors.password,
            })}
            {...register("password")}
          />
        </AuthField>

        <div className="flex flex-col gap-2">
          <label className="flex min-h-11 items-start gap-3 text-body">
            <input
              id="register-terms"
              type="checkbox"
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={describedBy("register-terms", {
                hint: true,
                error: !!errors.acceptTerms,
              })}
              className="mt-1 size-5 shrink-0 accent-brand"
              {...register("acceptTerms")}
            />
            <span data-register-consent-text>{consent.text}</span>
          </label>
          <p id="register-terms-hint" className="text-body text-ink-secondary">
            <Link
              href={legalPath("terms")}
              target="_blank"
              rel="noopener"
              className="underline underline-offset-4"
            >
              {m.register.consentLinks.terms}
            </Link>{" "}
            ·{" "}
            <Link
              href={legalPath("privacy")}
              target="_blank"
              rel="noopener"
              className="underline underline-offset-4"
            >
              {m.register.consentLinks.privacy}
            </Link>
            {consent.versioned ? null : ` (${m.register.draftNotice})`}
          </p>
          {errors.acceptTerms ? (
            <p id="register-terms-error" role="alert" className="text-body text-tone-problem-fg">
              {errors.acceptTerms.message}
            </p>
          ) : null}
        </div>

        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? m.common.submitting : m.register.submit}
        </Button>

        <p className="text-body text-ink-secondary">
          {m.register.haveAccount}{" "}
          <Link href={loginHref} className="text-link underline-offset-4 hover:underline">
            {m.register.login}
          </Link>
        </p>
      </UntilActive>
    </form>
  );
}

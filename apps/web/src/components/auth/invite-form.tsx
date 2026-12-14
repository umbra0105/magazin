"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "@/components/store-link";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Input, PasswordInput } from "@ecom/ui";
import { acceptInvitationAction } from "@/app/(auth)/admin/invitatie/[token]/actions";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";
import { AuthField, describedBy } from "./auth-field";
import { FormAlert } from "./form-alert";

const m = getMessages().admin.invite;
const common = getMessages().auth.common;
const MAX_PASSWORD = 128;

/** Numele și parola contului nou. Emailul vine din invitație, pe server; aici doar se arată. */
export function InviteForm({
  token,
  email,
  minPasswordLength,
}: {
  token: string;
  email: string;
  minPasswordLength: number;
}) {
  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, m.nameRequired).max(100),
        password: z
          .string()
          .min(minPasswordLength, m.passwordShort(minPasswordLength))
          .max(MAX_PASSWORD, common.passwordMax(MAX_PASSWORD)),
      }),
    [minPasswordLength],
  );
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: "", password: "" } });

  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(values: Values) {
    setFormError(null);
    try {
      const result = await acceptInvitationAction({ token, ...values });
      if (result.ok) setDone(true);
      else setFormError(result.message ?? m.generic);
    } catch {
      setFormError(m.generic);
    }
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4" data-invite-done>
        <FormAlert tone="success">{m.done}</FormAlert>
        <Link
          href="/autentificare?next=/admin"
          className="text-body text-link underline-offset-4 hover:underline"
        >
          {m.login}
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
        <p className="text-body">
          {m.emailLabel} <strong className="break-all">{email}</strong>
        </p>
        <AuthField id="invite-name" label={m.name} error={errors.name?.message}>
          <Input
            id="invite-name"
            autoComplete="name"
            maxLength={100}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describedBy("invite-name", { error: !!errors.name })}
            {...register("name")}
          />
        </AuthField>
        <AuthField
          id="invite-password"
          label={m.password}
          hint={m.passwordHint(minPasswordLength)}
          error={errors.password?.message}
        >
          <PasswordInput
            id="invite-password"
            autoComplete="new-password"
            showLabel={common.showPassword}
            hideLabel={common.hidePassword}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={describedBy("invite-password", {
              hint: true,
              error: !!errors.password,
            })}
            {...register("password")}
          />
        </AuthField>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? m.submitting : m.submit}
        </Button>
      </UntilActive>
    </form>
  );
}

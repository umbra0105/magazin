"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { StoreButton } from "@ecom/ui";
import { authPost } from "@/lib/auth-client";
import { getStoreMessages } from "@/messages/store";
import { navigateTo } from "@/lib/sensitive-path";
import { UntilActive } from "@/components/until-active";

const m = getStoreMessages().account.nav;

/** Deconectarea din contul clientului (vitrina): aceeași rută de autentificare ca în rest, cu butonul vitrinei. */
export function AccountSignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function signOut() {
    setPending(true);
    const result = await authPost("/api/auth/sign-out", {});
    if (result.ok) {
      if (!navigateTo(router, "/", { replace: true })) router.refresh();
      return;
    }
    setPending(false);
  }
  return (
    <UntilActive>
      <StoreButton type="button" variant="secondary" onClick={signOut} disabled={pending}>
        {m.signOut}
      </StoreButton>
    </UntilActive>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@ecom/ui";
import { TwoFactorSetup } from "@/components/admin/security/two-factor-setup";
import { authPost } from "@/lib/auth-client";
import { navigateTo } from "@/lib/sensitive-path";
import { getMessages } from "@/messages";

const m = getMessages().admin.twoFactor;

/** Configurarea obligatorie: până la final, singura altă ieșire e deconectarea. */
export function TwoFactorGate() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  async function signOut() {
    setLeaving(true);
    const result = await authPost("/api/auth/sign-out", {});
    if (!result.ok) return setLeaving(false);
    navigateTo(router, "/autentificare", { replace: true });
  }

  return (
    <div className="flex flex-col gap-4">
      <TwoFactorSetup
        onDone={() => {
          navigateTo(router, "/admin", { replace: true });
        }}
      />
      <Button type="button" variant="outline" disabled={leaving} onClick={signOut}>
        {m.signOut}
      </Button>
    </div>
  );
}

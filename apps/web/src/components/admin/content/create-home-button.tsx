"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@ecom/ui";
import { createHomePage } from "@/app/(admin)/admin/continut/pagini/actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.content.editor;

/** Pe o instalare fără seed: creează pagina de start cu compoziția pe care magazinul o arată deja. */
export function CreateHomeButton({
  label,
  toEditor = false,
}: {
  label: string;
  /** Din «Editor pe site»: pagina creată se deschide direct în editor. */
  toEditor?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              const result = await createHomePage({});
              if (result.ok)
                router.push(
                  toEditor ? `/admin/editor/${result.id}` : `/admin/continut/pagini/${result.id}`,
                );
              else setProblem(result.message ?? m.errors.generic);
            } catch {
              setProblem(m.errors.generic);
            }
          })
        }
      >
        {label}
      </Button>
      {problem ? (
        <span role="alert" className="text-label text-tone-problem-fg">
          {problem}
        </span>
      ) : null}
    </span>
  );
}

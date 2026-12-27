"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@ecom/ui";
import { movePortfolioWork } from "@/app/(admin)/admin/continut/lucrari/actions";
import { getMessages } from "@/messages";

const all = getMessages().admin.portfolio;

/** Săgețile de ordonare ale unui rând din lista lucrărilor. */
export function MoveWorkButtons({
  id,
  title,
  first,
  last,
}: {
  id: string;
  title: string;
  first: boolean;
  last: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const move = (direction: "up" | "down") => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await movePortfolioWork({ id, direction });
        if (!result.ok) return setProblem(result.message ?? all.errors.generic);
        router.refresh();
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex justify-end gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={pending || first}
          aria-label={all.moveUp(title)}
          title={all.moveUpShort}
          onClick={() => move("up")}
        >
          <ArrowUp aria-hidden="true" className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={pending || last}
          aria-label={all.moveDown(title)}
          title={all.moveDownShort}
          onClick={() => move("down")}
        >
          <ArrowDown aria-hidden="true" className="size-4" />
        </Button>
      </div>
      {problem ? (
        <p role="alert" className="text-label text-tone-problem-fg">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

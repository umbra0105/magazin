"use client";

import type { FeatureKey } from "@ecom/core";
import { Button, Card, Dialog } from "@ecom/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setFeatureFlag } from "@/app/(admin)/admin/setari/actions";
import { getMessages } from "@/messages";
import type { FeatureHelp } from "@/messages/admin-features-ro";

const m = getMessages().admin.features;

export interface FeatureItem extends FeatureHelp {
  key: FeatureKey;
  name: string;
  enabled: boolean;
  /** Motivele de refuz al opririi, deja formulate (goale când se poate opri). */
  blockers: string[];
  /** Ce rămâne salvat, dar nu se mai vede, cu număr. */
  notices: string[];
}

export function FeatureList({ items }: { items: FeatureItem[] }) {
  const router = useRouter();
  const [pending, startChange] = useTransition();
  const [asking, setAsking] = useState<FeatureKey | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const current = items.find((item) => item.key === asking) ?? null;

  const change = (item: FeatureItem, enabled: boolean) => {
    setAsking(null);
    setStatus(null);
    setProblem(null);
    startChange(async () => {
      try {
        const result = await setFeatureFlag({ key: item.key, enabled });
        if (result.ok) setStatus((enabled ? m.turnedOn : m.turnedOff)(item.name));
        else setProblem(result.message);
      } catch {
        setProblem(m.failed);
      }
      router.refresh();
    });
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {/* mesajele stau sus și rămân vizibile la derulare: comutatorul poate fi jos în listă */}
      <div className="sticky top-2 z-10 flex flex-col gap-2 empty:hidden">
        {pending || status ? (
          <p
            role="status"
            className="rounded-lg border border-line-subtle bg-surface-page p-3 text-body"
            data-feature-status
          >
            {pending ? m.saving : status}
          </p>
        ) : null}
        {problem ? (
          <p
            role="alert"
            className="rounded-lg border border-line-subtle bg-surface-page p-3 text-body text-tone-problem-fg"
          >
            {problem}
          </p>
        ) : null}
      </div>
      <ul className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item.key}>
            <Card className="flex flex-col gap-3 p-4" data-feature={item.key}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-section">{item.name}</h2>
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={m.toggleLabel(item.name)}
                    checked={item.enabled}
                    disabled={pending}
                    onChange={(event) =>
                      event.target.checked ? change(item, true) : setAsking(item.key)
                    }
                    className="size-5 accent-brand"
                  />
                  <span aria-hidden="true">{m.toggle}</span>
                </label>
              </div>
              <dl className="flex flex-col gap-2 text-body">
                <div>
                  <dt className="text-label text-ink-secondary">{m.appears}</dt>
                  <dd>{item.appears}</dd>
                </div>
                <div>
                  <dt className="text-label text-ink-secondary">{m.configure}</dt>
                  <dd>{item.configure}</dd>
                </div>
                <div>
                  <dt className="text-label text-ink-secondary">{m.off}</dt>
                  <dd>{item.off}</dd>
                </div>
              </dl>
              {item.links.length > 0 ? (
                item.enabled ? (
                  <p className="flex flex-wrap gap-x-4 gap-y-2 text-body">
                    {item.links.map((link) => (
                      <Link key={link.href} href={link.href} className="underline">
                        {link.label}
                      </Link>
                    ))}
                  </p>
                ) : (
                  <p className="text-label text-ink-secondary">{m.linksAfter}</p>
                )
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
      <Dialog
        open={current !== null}
        onClose={() => setAsking(null)}
        title={
          current === null
            ? ""
            : (current.blockers.length > 0 ? m.blockedTitle : m.confirmTitle)(current.name)
        }
        closeLabel={m.close}
        className="max-w-lg"
      >
        {current ? (
          <div className="flex flex-col gap-3 text-body" data-feature-confirm>
            {current.blockers.length > 0 ? (
              <>
                <p>{m.blockedIntro}</p>
                <ul className="flex list-disc flex-col gap-1 pl-5">
                  {current.blockers.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            ) : null}
            <p>{current.off}</p>
            {current.blockers.length === 0 && current.notices.length > 0 ? (
              <>
                <p>{m.noticesIntro}</p>
                <ul className="flex list-disc flex-col gap-1 pl-5">
                  {current.notices.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {current.blockers.length === 0 && current.notices.length === 0 ? (
              <p>{m.noImpact}</p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="outline" onClick={() => setAsking(null)}>
                {current.blockers.length > 0 ? m.close : m.cancel}
              </Button>
              {current.blockers.length === 0 ? (
                <Button onClick={() => change(current, false)}>{m.confirm}</Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

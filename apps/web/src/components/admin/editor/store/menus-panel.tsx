"use client";

import { useRef, useState } from "react";
import { Button, Section } from "@ecom/ui";
import { MenuDraft, type EditorMenu } from "@/components/admin/content/menu-editor";
import { focusFirstError, type FieldErrors } from "@/components/admin/content/field-error";
import { getMessages } from "@/messages";

const m = getMessages().admin.storeEditor;
const menusText = getMessages().admin.content.menus;

/** Meniurile, fiecare cu «Aplică» al lui: schimbarea ajunge în ciornă, nu direct în magazin. */
export function MenusPanel({
  menus,
  version,
  blog,
  canWrite,
  busy,
  errors,
  onApply,
  onDirty,
}: {
  menus: readonly EditorMenu[];
  /** La o stare nouă de pe server, formularele pornesc de la ea. */
  version: number;
  blog: boolean;
  canWrite: boolean;
  busy: boolean;
  errors: Readonly<Record<string, FieldErrors>>;
  onApply: (key: string, items: Record<string, unknown>[]) => Promise<boolean>;
  onDirty: (key: string, dirty: boolean) => void;
}) {
  return (
    <div data-menus-panel className="flex flex-col gap-4">
      <p className="text-label text-ink-secondary">{m.menusHelp}</p>
      {menus.map((menu) => (
        <OneMenu
          key={menu.key}
          menu={menu}
          version={version}
          blog={blog}
          canWrite={canWrite}
          busy={busy}
          errors={errors[menu.key] ?? {}}
          onApply={onApply}
          onDirty={onDirty}
        />
      ))}
    </div>
  );
}

function OneMenu({
  menu,
  version,
  blog,
  canWrite,
  busy,
  errors,
  onApply,
  onDirty,
}: {
  menu: EditorMenu;
  version: number;
  blog: boolean;
  canWrite: boolean;
  busy: boolean;
  errors: FieldErrors;
  onApply: (key: string, items: Record<string, unknown>[]) => Promise<boolean>;
  onDirty: (key: string, dirty: boolean) => void;
}) {
  // ce e scris și neaplicat rămâne și când starea se reîmprospătează din alt motiv
  const [shown, setShown] = useState({ version, items: menu.items });
  const [dirty, setDirty] = useState(false);
  const items = useRef<Record<string, unknown>[]>([]);
  const box = useRef<HTMLDivElement>(null);
  if (!dirty && shown.version !== version) setShown({ version, items: menu.items });
  const name = menusText.names[menu.key];

  return (
    <div ref={box} data-menu={menu.key}>
      <Section collapsible id={`store-menu-${menu.key}`} title={name}>
        <div className="flex flex-col gap-3">
          <MenuDraft
            key={shown.version}
            menu={{ ...menu, items: shown.items }}
            blog={blog}
            canWrite={canWrite}
            errors={errors}
            onItems={(next, changed) => {
              items.current = next;
              setDirty(changed);
              onDirty(menu.key, changed);
            }}
          />
          {canWrite ? (
            <div>
              <Button
                type="button"
                disabled={busy || !dirty}
                aria-label={m.applyMenuNamed(name)}
                onClick={() => {
                  void onApply(menu.key, items.current).then((ok) => {
                    if (!ok) return focusFirstError(box.current);
                    setDirty(false);
                    onDirty(menu.key, false);
                  });
                }}
              >
                {m.applyMenu}
              </Button>
            </div>
          ) : null}
        </div>
      </Section>
    </div>
  );
}

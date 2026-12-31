"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useContext,
  createContext,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import type { MenuItemView, MenuKey, MenuLinkType } from "@ecom/core";
import { Badge, Button, Input, Label, Section, Select } from "@ecom/ui";
import { saveContentMenus } from "@/app/(admin)/admin/continut/meniuri/actions";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";
import { ConfirmDialog } from "./confirm-dialog";
import { FieldError, errorProps, focusFirstError, type FieldErrors } from "./field-error";
import { TargetPicker } from "./target-picker";

const m = getMessages().admin.content.menus;

const LINK_TYPES = Object.keys(m.types) as MenuLinkType[];

interface Item {
  uid: string;
  label: string;
  linkType: MenuLinkType;
  targetId: string;
  targetLabel: string;
  url: string;
  openInNewTab: boolean;
  /** Rămâne în meniu, dar nu se arată în magazin. */
  hidden: boolean;
  /** Ținta salvată nu se vede în magazin (ștearsă, nepublicată sau inactivă). */
  missing: boolean;
  children: Item[];
}

export interface EditorMenu {
  key: MenuKey;
  maxDepth: number;
  items: MenuItemView[];
}

function fromView(view: MenuItemView): Item {
  return {
    uid: view.id,
    label: view.label,
    linkType: view.linkType,
    targetId: view.targetId ?? "",
    targetLabel: view.targetLabel ?? "",
    url: view.url ?? "",
    openInNewTab: view.openInNewTab,
    hidden: view.hidden,
    missing: view.missing,
    children: view.children.map(fromView),
  };
}

const toInput = (item: Item): Record<string, unknown> => ({
  label: item.label,
  linkType: item.linkType,
  targetId: item.linkType === "url" ? null : item.targetId,
  url: item.linkType === "url" ? item.url : null,
  openInNewTab: item.openInNewTab,
  ...(item.hidden ? { hidden: true } : {}),
  ...(item.children.length > 0 ? { children: item.children.map(toInput) } : {}),
});

const serialize = (items: readonly Item[]): string => JSON.stringify(items.map(toInput));

let counter = 0;
const emptyItem = (): Item => ({
  uid: `nou-${(counter += 1)}`,
  label: "",
  linkType: "url",
  targetId: "",
  targetLabel: "",
  url: "",
  openInNewTab: false,
  hidden: false,
  missing: false,
  children: [],
});

/** Un singur meniu, pentru editorul magazinului: ciorna o ține locală și dă elementele în forma de salvare. */
export function MenuDraft({
  menu,
  blog,
  canWrite,
  errors,
  onItems,
}: {
  menu: EditorMenu;
  blog: boolean;
  canWrite: boolean;
  errors: FieldErrors;
  /** La fiecare schimbare; `dirty` = diferă de ce s-a primit. */
  onItems: (items: Record<string, unknown>[], dirty: boolean) => void;
}) {
  const [items, setItems] = useState(() => menu.items.map(fromView));
  const [initial] = useState(() => serialize(menu.items.map(fromView)));
  return (
    <OfferedTypes value={blog ? LINK_TYPES : LINK_TYPES.filter((type) => !isBlogType(type))}>
      <ItemList
        items={items}
        onChange={(next) => {
          setItems(next);
          onItems(next.map(toInput), serialize(next) !== initial);
        }}
        level={1}
        maxDepth={menu.maxDepth}
        path="items"
        errors={errors}
        canWrite={canWrite}
        server={menu.items}
      />
    </OfferedTypes>
  );
}

/** Tipurile de legătură oferite: cele spre blog doar cu flag-ul `blog` pornit. */
const OfferedTypes = createContext<readonly MenuLinkType[]>(LINK_TYPES);

export function MenusEditor({
  blog,
  ...props
}: {
  menus: readonly EditorMenu[];
  canWrite: boolean;
  blog: boolean;
}) {
  return (
    <UnsavedChangesProvider message={m.leaveWarning}>
      <OfferedTypes value={blog ? LINK_TYPES : LINK_TYPES.filter((type) => !isBlogType(type))}>
        <Editor {...props} />
      </OfferedTypes>
    </UnsavedChangesProvider>
  );
}

const isBlogType = (type: MenuLinkType): boolean => type === "blogPost" || type === "blogCategory";

function Editor({ menus, canWrite }: { menus: readonly EditorMenu[]; canWrite: boolean }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const initial = () =>
    Object.fromEntries(menus.map((menu) => [menu.key, menu.items.map(fromView)])) as Record<
      MenuKey,
      Item[]
    >;
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(() =>
    Object.fromEntries(Object.entries(initial()).map(([k, v]) => [k, serialize(v)])),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  const changed = useMemo(
    () => menus.map((menu) => menu.key).filter((key) => serialize(draft[key]) !== saved[key]),
    [menus, draft, saved],
  );
  useDirtyFlag("menus", changed.length > 0);

  const submit = (event: FormEvent) => {
    // căutarea țintei are formularul ei, într-un dialog portat: urcă aici prin React, dar nu salvează meniurile
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (!canWrite) return;
    setProblem(null);
    if (changed.length === 0) return setStatus(m.nothingToSave);
    const sent = changed.map((key) => ({ key, items: draft[key] }));
    setStatus("");
    startTransition(async () => {
      try {
        const result = await saveContentMenus({
          menus: sent.map(({ key, items }) => ({ key, items: items.map(toInput) })),
        });
        const done = new Set(result.saved);
        setSaved((current) => ({
          ...current,
          ...Object.fromEntries(
            sent
              .filter(({ key }) => done.has(key))
              .map(({ key, items }) => [key, serialize(items)]),
          ),
        }));
        if (result.ok) {
          setErrors({});
          setStatus(m.saved);
          router.refresh();
          return;
        }
        const fields = result.fields ?? {};
        setErrors(fields);
        setProblem(
          Object.keys(fields).length > 0 ? m.errors.fix : (result.message ?? m.errors.generic),
        );
        focusFirstError(formRef.current);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
      <UntilActive>
        <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-6">
          {menus.map((menu) => (
            <Section collapsible key={menu.key} id={`menu-${menu.key}`} title={m.names[menu.key]}>
              <div data-menu={menu.key} className="flex flex-col gap-3">
                <ItemList
                  items={draft[menu.key]}
                  onChange={(items) => {
                    setStatus("");
                    setErrors({});
                    setDraft((current) => ({ ...current, [menu.key]: items }));
                  }}
                  level={1}
                  maxDepth={menu.maxDepth}
                  path={`${menu.key}.items`}
                  errors={errors}
                  canWrite={canWrite}
                  // marcajul «țintă lipsă» vine de pe server, după ultima salvare
                  server={menu.items}
                />
              </div>
            </Section>
          ))}
        </fieldset>
        <div
          data-save-bar
          className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 border-t border-line-control bg-surface-page px-1 py-3"
        >
          {problem ? (
            <p
              role="alert"
              data-problem
              className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
            >
              {problem}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            {canWrite ? (
              <Button type="submit" disabled={pending}>
                {pending ? m.saving : m.save}
              </Button>
            ) : null}
            {changed.length > 0 && !pending ? (
              <span data-unsaved-mark className="text-body text-ink-secondary">
                {m.unsaved}
              </span>
            ) : null}
            <p role="status" aria-live="polite" className="text-body text-ink-secondary">
              {status}
            </p>
          </div>
        </div>
      </UntilActive>
    </form>
  );
}

interface ItemListProps {
  items: Item[];
  onChange: (items: Item[]) => void;
  level: number;
  maxDepth: number;
  path: string;
  errors: FieldErrors;
  canWrite: boolean;
  server: readonly MenuItemView[];
}

/** Elementele unui meniu (sau subelementele unuia), cu mutare prin butoane; `maxDepth` hotărăște dacă există subniveluri. */
function ItemList(props: ItemListProps) {
  const offered = useContext(OfferedTypes);
  const { items, onChange, level, maxDepth, path, errors, canWrite, server } = props;
  const [picking, setPicking] = useState<number | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const set = (index: number, change: Partial<Item>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...change } : item)));
  const move = (index: number, delta: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + delta, 0, item);
    onChange(next);
  };
  const missingNow = (item: Item): boolean =>
    server.some((view) => view.id === item.uid && view.missing && view.targetId === item.targetId);
  const picked = picking === null ? undefined : items[picking];

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 && level === 1 ? (
        <p className="text-body text-ink-secondary">{m.empty}</p>
      ) : null}
      <ol className="flex flex-col gap-3">
        {items.map((item, index) => {
          const at = `${path}.${index}`;
          const id = `menu-${item.uid}`;
          const name = item.label.trim() || m.unnamed;
          return (
            <li
              key={item.uid}
              data-menu-item={name}
              className="flex flex-col gap-3 rounded-lg border border-line-subtle p-3"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-label`}>{m.label}</Label>
                  <Input
                    id={`${id}-label`}
                    value={item.label}
                    maxLength={80}
                    onChange={(event) => set(index, { label: event.target.value })}
                    {...errorProps(errors, `${at}.label`)}
                  />
                  <FieldError errors={errors} path={`${at}.label`} />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-type`}>{m.type}</Label>
                  <Select
                    id={`${id}-type`}
                    value={item.linkType}
                    onChange={(event) =>
                      set(index, {
                        linkType: event.target.value as MenuLinkType,
                        targetId: "",
                        targetLabel: "",
                        url: "",
                        missing: false,
                      })
                    }
                  >
                    {LINK_TYPES.filter(
                      // un element existent spre blog își păstrează tipul în listă și cu blogul oprit
                      (type) => offered.includes(type) || type === item.linkType,
                    ).map((type) => (
                      <option key={type} value={type}>
                        {m.types[type]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              {item.linkType === "url" ? (
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-url`}>{m.url}</Label>
                  <Input
                    id={`${id}-url`}
                    value={item.url}
                    inputMode="url"
                    maxLength={500}
                    onChange={(event) => set(index, { url: event.target.value })}
                    {...errorProps(errors, `${at}.url`, `${id}-url-help`)}
                  />
                  <p id={`${id}-url-help`} className="text-label text-ink-secondary">
                    {m.urlHelp}
                  </p>
                  <FieldError errors={errors} path={`${at}.url`} />
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <span className="text-label text-ink-secondary">{m.target}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span data-target-label className="text-body">
                      {item.targetLabel || (item.targetId ? "" : m.noTarget)}
                    </span>
                    {item.targetId && missingNow(item) ? (
                      <Badge variant="warning" data-missing-target title={m.missingHelp}>
                        {m.missing}
                      </Badge>
                    ) : null}
                    {canWrite ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setPicking(index)}
                        {...errorProps(errors, `${at}.targetId`)}
                      >
                        {item.targetId ? m.changeTarget : m.chooseTarget}
                      </Button>
                    ) : null}
                  </div>
                  <FieldError errors={errors} path={`${at}.targetId`} />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex min-h-(--control-h) items-center gap-2 text-body">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={item.openInNewTab}
                    onChange={(event) => set(index, { openInNewTab: event.target.checked })}
                  />
                  {m.newTab}
                </label>
                <label className="flex min-h-(--control-h) items-center gap-2 text-body">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={item.hidden}
                    onChange={(event) => set(index, { hidden: event.target.checked })}
                  />
                  {m.hidden}
                </label>
                {canWrite ? (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={m.moveUp(name)}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden="true" className="size-4" />
                      {m.moveUpShort}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={m.moveDown(name)}
                      disabled={index === items.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" className="size-4" />
                      {m.moveDownShort}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={m.remove(name)}
                      title={m.removeConfirm}
                      onClick={() => setRemoving(index)}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
              {level < maxDepth ? (
                <div className="pl-4">
                  <ItemList
                    {...props}
                    items={item.children}
                    onChange={(children) => set(index, { children })}
                    level={level + 1}
                    path={`${at}.children`}
                    server={server.find((view) => view.id === item.uid)?.children ?? []}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {canWrite ? (
        <div>
          <Button type="button" variant="outline" onClick={() => onChange([...items, emptyItem()])}>
            <Plus aria-hidden="true" className="size-4" />
            {m.add}
          </Button>
        </div>
      ) : null}
      {picked && picked.linkType !== "url" ? (
        <TargetPicker
          linkType={picked.linkType}
          onClose={() => setPicking(null)}
          onChoose={(target) => {
            set(picking as number, {
              targetId: target.id,
              targetLabel: target.label,
              label: picked.label.trim() === "" ? target.label.slice(0, 80) : picked.label,
            });
            setPicking(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        title={m.removeTitle}
        text={m.removeText}
        confirmLabel={m.removeConfirm}
        cancelLabel={m.cancel}
        closeLabel={m.close}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          onChange(items.filter((_, i) => i !== removing));
          setRemoving(null);
        }}
      />
    </div>
  );
}

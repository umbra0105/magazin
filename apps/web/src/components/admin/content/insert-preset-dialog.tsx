"use client";

import { useEffect, useState, useTransition } from "react";
import type { Block, BlockType } from "@ecom/core";
import { Button, Dialog, Label, Select } from "@ecom/ui";
import { insertBlockPreset, loadBlockPresets } from "@/app/(admin)/admin/continut/blocuri/actions";
import { blockImageId, blockSummary } from "@/lib/block-summary";
import { getMessages } from "@/messages";

const m = getMessages().admin.content;
const p = m.presets;

interface Loaded {
  id: string;
  name: string;
  type: string;
  data: Record<string, unknown> | null;
}

const typeName = (type: string): string => m.blocks[type as BlockType]?.name ?? p.unknownType;

/**
 * «Inserează bloc salvat»: lista se citește la deschidere; fiecare «Inserează» cere de la server o copie nouă, re-validată.
 * Nimic nu se salvează până la salvarea ciornei.
 */
export function InsertPresetDialog({
  onInsert,
  onClose,
}: {
  onInsert: (name: string, block: Block, thumbs: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [presets, setPresets] = useState<readonly Loaded[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [type, setType] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    loadBlockPresets(null).then(
      (result) => {
        if (!live) return;
        if (!result.ok) return setProblem(result.message ?? m.editor.errors.generic);
        setPresets(result.presets);
        setThumbs(result.thumbs);
      },
      () => live && setProblem(m.editor.errors.generic),
    );
    return () => {
      live = false;
    };
  }, []);

  const insert = (preset: Loaded) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await insertBlockPreset({ id: preset.id });
        if (!result.ok) return setProblem(result.message ?? m.editor.errors.generic);
        onInsert(preset.name, result.block, result.thumbs);
      } catch {
        setProblem(m.editor.errors.generic);
      }
    });
  };

  const types = [...new Set((presets ?? []).map((preset) => preset.type))].sort((a, b) =>
    typeName(a).localeCompare(typeName(b), "ro"),
  );
  const shown = (presets ?? []).filter((preset) => type === "" || preset.type === type);

  return (
    <Dialog open onClose={onClose} title={p.insert.title} closeLabel={m.editor.close}>
      {problem ? (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      {presets === null ? (
        <p role="status" className="text-body text-ink-secondary">
          {problem ? "" : p.insert.loading}
        </p>
      ) : presets.length === 0 ? (
        <p className="text-body text-ink-secondary">{p.insert.empty}</p>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor="preset-type">{p.insert.type}</Label>
            <Select id="preset-type" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">{p.insert.allTypes}</option>
              {types.map((value) => (
                <option key={value} value={value}>
                  {typeName(value)}
                </option>
              ))}
            </Select>
          </div>
          <ul className="flex flex-col">
            {shown.map((preset) => {
              const thumb = preset.data ? thumbs[blockImageId(preset.data) ?? ""] : undefined;
              const summary = preset.data
                ? blockSummary(preset.data) || m.editor.noSummary
                : p.invalid;
              const about = `${typeName(preset.type)} · ${summary}`;
              return (
                <li
                  key={preset.id}
                  data-preset={preset.name}
                  className="flex items-center gap-3 border-b border-line-subtle py-2"
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- miniatură semnată din biblioteca media
                    <img
                      src={thumb}
                      alt=""
                      className="size-10 shrink-0 rounded-md bg-surface-hover object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="size-10 shrink-0 rounded-md bg-surface-hover"
                    />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="break-words text-body font-medium">{preset.name}</span>
                    <span title={about} className="truncate text-label text-ink-secondary">
                      {about}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending || preset.data === null}
                    aria-label={p.insert.action(preset.name)}
                    onClick={() => insert(preset)}
                  >
                    {p.insert.label}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="text-label text-ink-secondary">{p.insert.note}</p>
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={onClose}>
          {m.editor.close}
        </Button>
      </div>
    </Dialog>
  );
}

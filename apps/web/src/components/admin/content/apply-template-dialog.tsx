"use client";

import { useState } from "react";
import { Button, Dialog } from "@ecom/ui";
import type { TemplateView } from "@/lib/cms-templates";
import { getMessages } from "@/messages";
import { adminPortal } from "./admin-portal";
import { TemplateChoice } from "./template-choice";

const m = getMessages().admin.content;

/** Confirmarea aplicării: spune câte blocuri din ciornă se înlocuiesc și că publicul nu se schimbă. */
export function ApplyTemplateDialog({
  templates,
  blockCount,
  onClose,
  onConfirm,
}: {
  templates: readonly TemplateView[];
  blockCount: number;
  onClose: () => void;
  onConfirm: (template: TemplateView) => void;
}) {
  const [chosen, setChosen] = useState(templates[0]?.id ?? "");
  const template = templates.find((item) => item.id === chosen);
  return adminPortal(
    <Dialog open onClose={onClose} title={m.templates.applyTitle} closeLabel={m.editor.close}>
      <TemplateChoice
        legend={m.templates.pick}
        hideLegend
        templates={templates}
        value={chosen}
        onChange={setChosen}
      />
      <p
        data-template-warning
        className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
      >
        {m.templates.warning(blockCount)}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {m.editor.cancel}
        </Button>
        <Button
          type="button"
          disabled={!template}
          onClick={() => template && onConfirm(template)}
          data-confirm
        >
          {m.templates.confirm}
        </Button>
      </div>
    </Dialog>,
  );
}

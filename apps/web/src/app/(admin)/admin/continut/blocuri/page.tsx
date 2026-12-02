import type { Metadata } from "next";
import { can, isBlockType } from "@ecom/core";
import { PresetList } from "@/components/admin/content/preset-list";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { blockSummary } from "@/lib/block-summary";
import { getPresetService } from "@/lib/cms-admin";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.content;

export const metadata: Metadata = { title: m.presets.title };
export const dynamic = "force-dynamic";

/** Blocurile salvate (Faza 16b). Lista cere `content.read`; redenumirea și ștergerea cer `content.write`. */
export default async function BlockPresetsPage() {
  const subject = await requireAdmin({ permission: "content.read" });
  const [presets, regional] = await Promise.all([
    getPresetService().list(subject),
    getSettings().getGroup("regional"),
  ]);
  const canWrite = can(subject, "content.write");

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <PageHeader
        title={m.presets.title}
        count={presets.length}
        description={m.presets.description}
        notes={canWrite ? [] : [m.pages.readOnly]}
      />
      <PresetList
        canWrite={canWrite}
        rows={presets.map((preset) => ({
          id: preset.id,
          name: preset.name,
          typeName: isBlockType(preset.type) ? m.blocks[preset.type].name : m.presets.unknownType,
          summary: preset.block ? blockSummary(preset.block.data as Record<string, unknown>) : "",
          invalid: preset.block === null,
          author: preset.authorName ?? "",
          updated: formatDateTime(preset.updatedAt, regional.locale, regional.timezone),
        }))}
      />
    </div>
  );
}

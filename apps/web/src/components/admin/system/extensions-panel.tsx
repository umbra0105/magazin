"use client";

import { useState, useTransition } from "react";
import {
  Badge,
  Button,
  Dialog,
  Section,
  Table,
  TableCaption,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@ecom/ui";
import type { LoadReport } from "@ecom/extensions";
import { setSafeModeAction } from "@/app/(admin)/admin/sistem/actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.system.extensions;

/** Lista extensiilor găsite (doar citire) și comutatorul modului sigur. Nu există nicio acțiune de încărcare de fișiere. */
export function ExtensionsPanel({
  report,
  safeMode,
  folderConfigured,
  runtimeOff,
}: {
  report: LoadReport | null;
  safeMode: boolean;
  folderConfigured: boolean;
  runtimeOff: readonly string[];
}) {
  const [safe, setSafe] = useState(safeMode);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const modeText =
    !report || report.mode === "none"
      ? m.mode.none
      : report.mode === "safe"
        ? m.mode.safe
        : m.mode.active;
  const toggle = () =>
    start(async () => {
      setConfirming(false);
      setMessage(null);
      try {
        await setSafeModeAction({ enabled: !safe });
        setSafe(!safe);
        setMessage(m.safeMode.saved);
      } catch {
        setMessage(m.safeMode.failed);
      }
    });

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <dl className="grid gap-x-8 gap-y-2 text-body sm:grid-cols-[max-content_1fr]">
        <dt className="text-ink-secondary">{m.mode.label}</dt>
        <dd>{modeText}</dd>
        <dt className="text-ink-secondary">{m.folder.label}</dt>
        <dd className="break-all">{folderConfigured ? (report?.dir ?? "") : m.folder.notSet}</dd>
        {report ? (
          <>
            <dt className="text-ink-secondary">{m.loadedAt.label}</dt>
            <dd>{new Date(report.loadedAt).toLocaleString("ro-RO")}</dd>
          </>
        ) : null}
      </dl>

      <Section id="ext-loaded" title={m.loaded.heading}>
        {report && report.loaded.length > 0 ? (
          <Table>
            <TableCaption>{m.loaded.heading}</TableCaption>
            <THead>
              <Tr>
                <Th>{m.loaded.columns.name}</Th>
                <Th priority="secondary">{m.loaded.columns.version}</Th>
                <Th priority="tertiary">{m.loaded.columns.coreRange}</Th>
                <Th priority="secondary">{m.loaded.columns.hooks}</Th>
              </Tr>
            </THead>
            <TBody>
              {report.loaded.map((extension) => (
                <Tr key={extension.name}>
                  <Td>
                    <span className="font-medium">{extension.name}</span>{" "}
                    {runtimeOff.includes(extension.name) ? (
                      <Badge variant="danger">{m.runtimeOff}</Badge>
                    ) : (
                      <Badge variant="success">{m.loaded.status}</Badge>
                    )}
                    {extension.description ? (
                      <span className="block text-ink-secondary">{extension.description}</span>
                    ) : null}
                  </Td>
                  <Td priority="secondary">{extension.version}</Td>
                  <Td priority="tertiary">
                    {m.core.range(extension.core.min, extension.core.max)}
                  </Td>
                  <Td priority="secondary">
                    {extension.events.length + extension.filters.length === 0 ? (
                      m.loaded.noHooks
                    ) : (
                      <>
                        {extension.events.length > 0 ? (
                          <span className="block">
                            {m.loaded.events}: {extension.events.join(", ")}
                          </span>
                        ) : null}
                        {extension.filters.length > 0 ? (
                          <span className="block">
                            {m.loaded.filters}: {extension.filters.join(", ")}
                          </span>
                        ) : null}
                      </>
                    )}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <p className="text-body text-ink-secondary">{m.loaded.none}</p>
        )}
      </Section>

      <Section id="ext-disabled" title={m.disabled.heading}>
        {report && report.disabled.length > 0 ? (
          <Table>
            <TableCaption>{m.disabled.heading}</TableCaption>
            <THead>
              <Tr>
                <Th>{m.disabled.columns.name}</Th>
                <Th>{m.disabled.columns.reason}</Th>
              </Tr>
            </THead>
            <TBody>
              {report.disabled.map((extension) => (
                <Tr key={extension.name}>
                  <Td>
                    <span className="font-medium">{extension.name}</span>{" "}
                    <Badge variant="warning">{m.disabled.status}</Badge>
                  </Td>
                  <Td>{extension.reason}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <p className="text-body text-ink-secondary">{m.disabled.none}</p>
        )}
      </Section>

      <Section id="ext-ui" title={m.ui.heading} description={m.ui.description}>
        <dl className="grid gap-x-8 gap-y-2 text-body sm:grid-cols-[max-content_1fr]">
          <dt className="text-ink-secondary">{m.ui.overrides}</dt>
          <dd>
            {report && report.ui.overrides.length > 0 ? report.ui.overrides.join(", ") : m.ui.none}
          </dd>
          <dt className="text-ink-secondary">{m.ui.blocks}</dt>
          <dd>{report && report.ui.blocks.length > 0 ? report.ui.blocks.join(", ") : m.ui.none}</dd>
        </dl>
      </Section>

      <Section id="ext-safe" title={m.safeMode.heading} description={m.safeMode.description}>
        <p className="text-body" role="status" data-safe-mode>
          {safe ? m.safeMode.current.on : m.safeMode.current.off}
        </p>
        <Button
          className="self-start"
          variant="outline"
          disabled={pending}
          onClick={() => setConfirming(true)}
        >
          {safe ? m.safeMode.turnOff : m.safeMode.turnOn}
        </Button>
        <p role="status" className="min-h-5 text-body" data-safe-mode-result>
          {message ?? ""}
        </p>
      </Section>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={safe ? m.safeMode.confirmOffTitle : m.safeMode.confirmOnTitle}
        description={safe ? m.safeMode.confirmOffBody : m.safeMode.confirmOnBody}
        closeLabel={m.safeMode.close}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirming(false)}>
            {m.safeMode.cancel}
          </Button>
          <Button onClick={toggle}>{m.safeMode.confirm}</Button>
        </div>
      </Dialog>
    </div>
  );
}

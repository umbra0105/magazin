"use client";

/** Cererile asistentului: mereu POST cu corp, pe `/api/install/*`. Codul și parola nu ajung niciodată în adresă. */
export interface Reply {
  status: number;
  data: { ok?: boolean; errors?: Record<string, string>; error?: string } & Record<string, unknown>;
}

async function reply(response: Promise<Response>): Promise<Reply> {
  try {
    const got = await response;
    const data = (await got.json().catch(() => ({}))) as Reply["data"];
    return { status: got.status, data };
  } catch {
    return { status: 0, data: {} };
  }
}

export function send(action: string, body: unknown = {}): Promise<Reply> {
  return reply(
    fetch(`/api/install/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export function upload(file: File): Promise<Reply> {
  return reply(
    fetch("/api/install/upload", {
      method: "POST",
      headers: { "x-file-name": encodeURIComponent(file.name) },
      body: file,
    }),
  );
}

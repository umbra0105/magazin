/**
 * Cereri GET simple, fără browser (pentru coduri de răspuns și antete). Redirecționările nu se urmează. Numele
 * «*.localhost» duc la calculatorul acesta, ca în browser (Node nu le rezolvă singur pe toate sistemele).
 */
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";

export interface HttpReply {
  status: number;
  headers: Record<string, string>;
  text: string;
}

const loopback: LookupFunction = (_hostname, options, callback) => {
  if (options.all) callback(null, [{ address: "127.0.0.1", family: 4 }]);
  else callback(null, "127.0.0.1", 4);
};

export function httpGet(url: URL, ignoreTls: boolean): Promise<HttpReply> {
  const client = url.protocol === "https:" ? https : http;
  const local = url.hostname.endsWith(".localhost");
  return new Promise((resolve, reject) => {
    const request = client.get(
      url,
      {
        rejectUnauthorized: !ignoreTls,
        timeout: 30_000,
        ...(local ? { lookup: loopback } : {}),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [name, value] of Object.entries(response.headers))
            if (value !== undefined)
              headers[name] = Array.isArray(value) ? value.join(", ") : value;
          resolve({
            status: response.statusCode ?? 0,
            headers,
            text: Buffer.concat(chunks).toString("utf8"),
          });
        });
        response.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new Error(`${url.pathname}: fără răspuns`)));
    request.on("error", reject);
  });
}

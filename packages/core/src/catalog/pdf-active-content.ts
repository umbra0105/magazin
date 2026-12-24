import { inflateSync } from "node:zlib";

/**
 * Conținutul activ dintr-un PDF: nume de acțiuni și de obiecte care fac cititorul să execute, să deschidă sau să trimită
 * ceva. Se caută în structura brută ȘI în fluxurile de obiecte (`/ObjStm`, comprimate), unde programele moderne țin
 * dicționarele. Numele ofuscate cu `#xx` se decodează. NU e o sanitizare: un PDF trece numai dacă nu găsim nimic, iar
 * un flux de obiecte pe care nu îl putem citi (criptat, alt filtru, stricat, prea mare) îl refuză.
 */

/** Cât se despachetează cel mult din toate fluxurile de obiecte ale unui fișier. Peste, fișierul e refuzat. */
const INFLATE_BUDGET = 24 * 1024 * 1024;

const NAME_END = "(?![A-Za-z0-9])";
const named = (name: string): RegExp => new RegExp(`/${name}${NAME_END}`);

const MARKERS: readonly { name: string; pattern: RegExp }[] = [
  { name: "JavaScript", pattern: named("JavaScript") },
  { name: "JS", pattern: named("JS") },
  { name: "Launch", pattern: named("Launch") },
  { name: "EmbeddedFile", pattern: named("EmbeddedFiles?") },
  { name: "RichMedia", pattern: named("RichMedia") },
  { name: "XFA", pattern: named("XFA") },
  { name: "SubmitForm", pattern: named("SubmitForm") },
  { name: "GoToR", pattern: named("GoToR") },
  { name: "ImportData", pattern: named("ImportData") },
  // Numele scurte se cer în context (dicționar, referință sau șir), ca octeții unui flux comprimat să nu pară conținut.
  { name: "AA", pattern: /\/AA\s*(?:<<|\d+\s+\d+\s+R(?![A-Za-z0-9]))/ },
  { name: "URI", pattern: /\/URI\s*[(<]|\/S\s*\/URI(?![A-Za-z0-9])/ },
];

/** `latin1` păstrează 1 octet = 1 caracter; `#xx` din nume (ofuscare, ex. `/J#61vaScript`) se decodează. */
const decodeNames = (text: string): string =>
  text.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );

interface ObjectStreams {
  /** Conținutul despachetat al fiecărui flux de obiecte. */
  contents: string[];
  /** Obiectele din fluxuri, după număr. */
  objects: Map<number, string>;
  unreadable: boolean;
}

/** Ultimul antet `N G obj` dinaintea poziției: de acolo începe dicționarul fluxului. */
function dictionaryBefore(text: string, position: number): string {
  const window = text.slice(Math.max(0, position - 4096), position);
  let start = 0;
  for (const match of window.matchAll(/\d+\s+\d+\s+obj(?![A-Za-z0-9])/g)) start = match.index;
  return window.slice(start);
}

function streamData(text: string, start: number, dictionary: string): string {
  const length = /\/Length\s+(\d+)(?!\d|\s+\d+\s+R)/.exec(dictionary);
  if (length) {
    const end = start + Number(length[1]);
    if (/^\s*endstream/.test(text.slice(end, end + 32))) return text.slice(start, end);
  }
  const end = text.indexOf("endstream", start);
  return end === -1 ? "" : text.slice(start, end).replace(/\r?\n$/, "");
}

/** `null` = nu putem citi conținutul (alt filtru, predictor, fișier extern, date stricate sau peste plafon). */
function decodeStream(dictionary: string, data: string, budget: number): string | null {
  if (/\/F\s*[(<]/.test(dictionary)) return null;
  if (/\/Predictor\s+(?!1(?!\d))\d/.test(dictionary)) return null;
  const filter = /\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9]+|\d+\s+\d+\s+R)/.exec(dictionary)?.[1];
  const filters = filter === undefined ? [] : (filter.match(/\/[A-Za-z0-9]+|\d+/g) ?? ["?"]);
  if (filters.length === 0) return data.length <= budget ? data : null;
  if (filters.length > 1 || (filters[0] !== "/FlateDecode" && filters[0] !== "/Fl")) return null;
  try {
    return inflateSync(Buffer.from(data, "latin1"), {
      maxOutputLength: Math.max(1, budget),
    }).toString("latin1");
  } catch {
    return null;
  }
}

function objectStreams(raw: string): ObjectStreams {
  const result: ObjectStreams = { contents: [], objects: new Map(), unreadable: false };
  let budget = INFLATE_BUDGET;
  let readDeclared = 0;
  for (const match of raw.matchAll(/(?<!end)stream(?:\r\n|\n|\r)/g)) {
    const dictionary = decodeNames(dictionaryBefore(raw, match.index));
    if (!named("ObjStm").test(dictionary)) continue;
    if (/\/Type\s*\/ObjStm(?![A-Za-z0-9])/.test(dictionary)) readDeclared += 1;
    const data = streamData(raw, match.index + match[0].length, dictionary);
    const content = decodeStream(dictionary, data, budget);
    if (content === null) {
      result.unreadable = true;
      continue;
    }
    budget -= content.length;
    result.contents.push(decodeNames(content));

    const count = Number(/\/N\s+(\d+)/.exec(dictionary)?.[1] ?? 0);
    const first = Number(/\/First\s+(\d+)/.exec(dictionary)?.[1] ?? 0);
    const header = content.slice(0, first).trim().split(/\s+/).map(Number);
    for (let index = 0; index < Math.min(count, header.length / 2); index += 1) {
      const from = first + header[2 * index + 1]!;
      const to =
        header[2 * index + 3] === undefined ? content.length : first + header[2 * index + 3]!;
      result.objects.set(header[2 * index]!, decodeNames(content.slice(from, to)));
    }
  }
  // Un flux de obiecte declarat, dar pe care nu l-am citit.
  const declared = decodeNames(raw).match(/\/Type\s*\/ObjStm(?![A-Za-z0-9])/g)?.length ?? 0;
  if (declared > readDeclared) result.unreadable = true;
  return result;
}

/** Primul dicționar de la începutul textului, cu perechile `<< >>` potrivite. */
function dictionaryAt(text: string): string {
  let depth = 0;
  for (const match of text.matchAll(/<<|>>/g)) {
    depth += match[0] === "<<" ? 1 : -1;
    if (depth === 0) return text.slice(0, match.index + 2);
  }
  return text;
}

/**
 * `/OpenAction` e obișnuit în PDF-uri fără nimic activ: o destinație (`[pagină /Fit]`) sau un salt în document (`/GoTo`).
 * Orice altceva, inclusiv o referință pe care nu o găsim, e o acțiune la deschidere.
 */
function opensWithAction(value: string, lookup: (id: number) => string | null, depth = 0): boolean {
  const text = value.trimStart();
  if (text.startsWith("[")) return false;
  if (text.startsWith("<<")) {
    return /\/S\s*\/([A-Za-z0-9]+)/.exec(dictionaryAt(text))?.[1] !== "GoTo";
  }
  const reference = /^(\d+)\s+\d+\s+R(?![A-Za-z0-9])/.exec(text);
  if (!reference || depth >= 3) return true;
  const target = lookup(Number(reference[1]));
  return target === null || opensWithAction(target, lookup, depth + 1);
}

export function findPdfActiveContent(bytes: Buffer): string[] {
  const raw = bytes.toString("latin1");
  const text = decodeNames(raw);
  const streams = objectStreams(raw);
  const segments = [text, ...streams.contents];

  const found = MARKERS.filter((m) => segments.some((s) => m.pattern.test(s))).map((m) => m.name);

  const lookup = (id: number): string | null => {
    const inStream = streams.objects.get(id);
    if (inStream !== undefined) return inStream;
    const direct = new RegExp(`(?<!\\d)${id}\\s+\\d+\\s+obj(?![A-Za-z0-9])`).exec(text);
    return direct
      ? text.slice(direct.index + direct[0].length, direct.index + direct[0].length + 4096)
      : null;
  };
  const opens = segments.some((segment) =>
    [...segment.matchAll(/\/OpenAction(?![A-Za-z0-9])/g)].some((m) =>
      opensWithAction(segment.slice(m.index + m[0].length, m.index + m[0].length + 4096), lookup),
    ),
  );
  if (opens) found.push("OpenAction");
  if (streams.unreadable) found.push("ObjStm");
  return found;
}

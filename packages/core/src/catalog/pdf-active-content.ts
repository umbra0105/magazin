import { inflateSync } from "node:zlib";

/**
 * Conținutul activ dintr-un PDF: nume de acțiuni și de obiecte care fac cititorul să execute, să deschidă sau să trimită
 * ceva. Se caută în structura brută ȘI în fluxurile de obiecte (`/ObjStm`, comprimate), unde programele moderne țin
 * dicționarele. Numele ofuscate cu `#xx` se decodează. NU e o sanitizare: un PDF trece numai dacă nu găsim nimic, iar
 * un flux de obiecte pe care nu îl putem citi (criptat, alt filtru, stricat, prea mare) îl refuză.
 *
 * Linkurile obișnuite trec (decizia utilizatorului, Faza 21): o acțiune `/URI` spre `http`, `https` sau `mailto`.
 * Orice altă adresă (`javascript:`, `file:`, relativă, necitibilă) refuză fișierul. O acțiune `/URI` pornită automat
 * (`/OpenAction`, `/AA`) rămâne refuzată de regulile acelor chei.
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
  { name: "GoToE", pattern: named("GoToE") },
  { name: "ImportData", pattern: named("ImportData") },
  // Numele scurte se cer în context (dicționar, referință sau șir), ca octeții unui flux comprimat să nu pară conținut.
  { name: "AA", pattern: /\/AA\s*(?:<<|\d+\s+\d+\s+R(?![A-Za-z0-9]))/ },
];

/** `latin1` păstrează 1 octet = 1 caracter; `#xx` din nume (ofuscare, ex. `/J#61vaScript`) se decodează. */
const decodeNames = (text: string): string =>
  text.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );

interface ObjectStreams {
  /** Conținutul despachetat al fiecărui flux de obiecte, cu numele nedecodate. */
  contents: string[];
  /** Obiectele din fluxuri, după număr (toate definițiile). */
  objects: Map<number, string[]>;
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
    result.contents.push(content);

    const count = Number(/\/N\s+(\d+)/.exec(dictionary)?.[1] ?? 0);
    const first = Number(/\/First\s+(\d+)/.exec(dictionary)?.[1] ?? 0);
    const header = content.slice(0, first).trim().split(/\s+/).map(Number);
    for (let index = 0; index < Math.min(count, header.length / 2); index += 1) {
      const from = first + header[2 * index + 1]!;
      const to =
        header[2 * index + 3] === undefined ? content.length : first + header[2 * index + 3]!;
      const id = header[2 * index]!;
      result.objects.set(id, [...(result.objects.get(id) ?? []), content.slice(from, to)]);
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
function opensWithAction(value: string, lookup: (id: number) => string[], depth = 0): boolean {
  const text = value.trimStart();
  if (text.startsWith("[")) return false;
  if (text.startsWith("<<")) {
    return /\/S\s*\/([A-Za-z0-9]+)/.exec(dictionaryAt(text))?.[1] !== "GoTo";
  }
  const reference = /^(\d+)\s+\d+\s+R(?![A-Za-z0-9])/.exec(text);
  if (!reference || depth >= 3) return true;
  const targets = lookup(Number(reference[1]));
  return (
    targets.length === 0 || targets.some((target) => opensWithAction(target, lookup, depth + 1))
  );
}

/**
 * Toate definițiile unui obiect: cele din fluxurile de obiecte și cele scrise direct. O actualizare incrementală poate
 * redefini un obiect, iar noi nu știm pe care o ia cititorul: fiecare trebuie să fie inofensivă.
 */
function definitions(id: number, raw: string, streams: ObjectStreams): string[] {
  const direct = new RegExp(`(?<!\\d)${id}\\s+\\d+\\s+obj(?![A-Za-z0-9])`, "g");
  return [
    ...(streams.objects.get(id) ?? []),
    ...[...raw.matchAll(direct)].map((match) => {
      const from = match.index + match[0].length;
      return raw.slice(from, from + 4096);
    }),
  ];
}

/** Spațiile și comentariile PDF de la începutul textului. */
const BLANK = /^(?:[\0\t\n\f\r ]|%[^\r\n]*)*/;

/** Peste această lungime, o adresă nu se mai citește (și fișierul e refuzat). */
const URI_LIMIT = 8192;

const ESCAPES: Readonly<Record<string, string>> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };

/** Un șir literal `( … )` cu paranteze perechi și secvențe `\`; `null` = neînchis sau prea lung. */
function literalString(text: string): string | null {
  let depth = 1;
  let out = "";
  let index = 1;
  while (index < text.length && out.length <= URI_LIMIT) {
    const char = text[index]!;
    if (char === "\\") {
      const next = text[index + 1];
      if (next === undefined) return null;
      const octal = /^[0-7]{1,3}/.exec(text.slice(index + 1, index + 4))?.[0];
      if (octal) {
        out += String.fromCharCode(Number.parseInt(octal, 8) & 0xff);
        index += 1 + octal.length;
      } else if (next === "\r" || next === "\n") {
        index += next === "\r" && text[index + 2] === "\n" ? 3 : 2;
      } else {
        out += ESCAPES[next] ?? next;
        index += 2;
      }
      continue;
    }
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth === 0) return out;
    }
    out += char;
    index += 1;
  }
  return null;
}

/** Un șir hexazecimal `< … >`; `null` = neînchis, cu alte caractere sau prea lung. */
function hexString(text: string): string | null {
  const end = text.indexOf(">");
  if (end === -1 || end > 3 * URI_LIMIT) return null;
  const digits = text.slice(1, end).replace(/[\0\t\n\f\r ]/g, "");
  if (!/^[0-9a-fA-F]*$/.test(digits)) return null;
  return Buffer.from(digits.length % 2 ? `${digits}0` : digits, "hex").toString("latin1");
}

/** `undefined` = valoarea nu e un șir; `null` = șir pe care nu îl putem citi. */
function stringAt(text: string): string | null | undefined {
  if (text.startsWith("(")) return literalString(text);
  if (text.startsWith("<") && !text.startsWith("<<")) return hexString(text);
  return undefined;
}

/** Adresa trebuie să înceapă cu o schemă permisă; orice altceva (și o adresă relativă) se refuză. */
function isSafeUri(bytes: string): boolean {
  let uri = bytes;
  if (bytes.startsWith("\xfe\xff")) {
    if (bytes.length % 2 !== 0) return false;
    uri = Buffer.from(bytes.slice(2), "latin1").swap16().toString("utf16le");
  } else if (bytes.startsWith("\xef\xbb\xbf")) {
    uri = bytes.slice(3);
  }
  return /^(?:https?|mailto):/i.test(uri.trim());
}

const NAME = /\/([^\0\t\n\f\r ()<>[\]{}/%]*)/g;

/** Există vreo cheie `/URI` cu o adresă nepermisă sau necitibilă? */
function hasUnsafeUri(raw: string, streams: ObjectStreams): boolean {
  for (const segment of [raw, ...streams.contents]) {
    for (const match of segment.matchAll(NAME)) {
      if (decodeNames(match[1]!) !== "URI") continue;
      const from = match.index + match[0].length;
      const value = segment.slice(from, from + 4 * URI_LIMIT).replace(BLANK, "");
      const string = stringAt(value);
      if (string === null || (string !== undefined && !isSafeUri(string))) return true;
      const reference = /^(\d{1,10})\s+\d{1,5}\s+R(?![A-Za-z0-9])/.exec(value);
      if (!reference) continue;
      const targets = definitions(Number(reference[1]), raw, streams).map((definition) =>
        stringAt(definition.replace(BLANK, "")),
      );
      if (targets.length === 0) return true;
      if (targets.some((target) => typeof target !== "string" || !isSafeUri(target))) return true;
    }
  }
  return false;
}

export function findPdfActiveContent(bytes: Buffer): string[] {
  const raw = bytes.toString("latin1");
  const text = decodeNames(raw);
  const streams = objectStreams(raw);
  const segments = [text, ...streams.contents.map(decodeNames)];

  const found = MARKERS.filter((m) => segments.some((s) => m.pattern.test(s))).map((m) => m.name);

  const lookup = (id: number): string[] => definitions(id, raw, streams).map(decodeNames);
  const opens = segments.some((segment) =>
    [...segment.matchAll(/\/OpenAction(?![A-Za-z0-9])/g)].some((m) =>
      opensWithAction(segment.slice(m.index + m[0].length, m.index + m[0].length + 4096), lookup),
    ),
  );
  if (opens) found.push("OpenAction");
  if (hasUnsafeUri(raw, streams)) found.push("URI");
  if (streams.unreadable) found.push("ObjStm");
  return found;
}

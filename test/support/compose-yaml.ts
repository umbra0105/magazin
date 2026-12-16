/**
 * Cititor pentru subsetul de YAML folosit în fișierele Compose ale pachetului: dicționare și liste pe indentare,
 * scalari simpli sau între ghilimele și liste pe un rând (`["a", "b"]`). Orice altă construcție (tab, ancoră, alias,
 * text pe mai multe rânduri, dicționar pe un rând) aruncă: mai bine un test care cade decât unul care citește greșit.
 */
export type Yaml = string | Yaml[] | { [key: string]: Yaml };

interface Line {
  indent: number;
  text: string;
  number: number;
}

/** Taie comentariul (`#` la început de rând sau după spațiu), fără să atingă ghilimelele. */
function stripComment(raw: string): string {
  let quote = "";
  for (let i = 0; i < raw.length; i++) {
    const char = raw.charAt(i);
    if (quote) {
      if (char === "\\" && quote === '"') i++;
      else if (char === quote) quote = "";
    } else if ((char === '"' || char === "'") && (i === 0 || /[\s[,:]/.test(raw.charAt(i - 1)))) {
      quote = char;
    } else if (char === "#" && (i === 0 || /\s/.test(raw.charAt(i - 1)))) {
      return raw.slice(0, i);
    }
  }
  return raw;
}

function scalar(text: string, number: number): Yaml {
  if (text.startsWith("[")) {
    if (!text.endsWith("]")) throw new Error(`rândul ${number}: listă neînchisă`);
    const inner = text.slice(1, -1).trim();
    if (inner === "") return [];
    const items = inner.match(/\s*(?:"(?:\\.|[^"\\])*"|'[^']*'|[^,]+)/g) ?? [];
    return items.map((item) => scalar(item.trim(), number));
  }
  if (text.startsWith('"')) return JSON.parse(text) as string;
  if (text.startsWith("'")) return text.slice(1, -1).replaceAll("''", "'");
  if (/^[&*|>{]/.test(text)) throw new Error(`rândul ${number}: construcție YAML nesuportată`);
  return text;
}

const KEY = /^([^\s:'"][^:'"]*|"[^"]*"|'[^']*'):(?:\s+(.*))?$/;

export function parseComposeYaml(source: string): Yaml {
  const lines: Line[] = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    if (raw.includes("\t")) throw new Error(`rândul ${index + 1}: tab`);
    const content = stripComment(raw).trimEnd();
    if (content.trim() === "") return;
    lines.push({
      indent: content.length - content.trimStart().length,
      text: content.trim(),
      number: index + 1,
    });
  });
  let position = 0;

  /** O listă `[ … ]` desfăcută pe mai multe rânduri (forma dată de Prettier). */
  function flow(number: number): Yaml {
    const parts: string[] = [];
    while (position < lines.length) {
      const text = (lines[position] as Line).text;
      parts.push(text);
      position++;
      if (text.endsWith("]")) return scalar(parts.join(" "), number);
    }
    throw new Error(`rândul ${number}: listă neînchisă`);
  }

  function block(indent: number): Yaml {
    const first = lines[position] as Line;
    return first.text === "-" || first.text.startsWith("- ") ? list(indent) : map(indent);
  }

  function list(indent: number): Yaml[] {
    const out: Yaml[] = [];
    while (position < lines.length) {
      const line = lines[position] as Line;
      if (line.indent !== indent || !(line.text === "-" || line.text.startsWith("- "))) break;
      const rest = line.text.slice(1).trim();
      if (rest === "") {
        position++;
        out.push(block((lines[position] as Line).indent));
      } else if (KEY.test(rest) && !/^["'[]/.test(rest)) {
        // element de listă care începe un dicționar pe același rând
        lines[position] = { indent: indent + 2, text: rest, number: line.number };
        out.push(map(indent + 2));
      } else {
        position++;
        out.push(scalar(rest, line.number));
      }
    }
    return out;
  }

  function map(indent: number): { [key: string]: Yaml } {
    const out: { [key: string]: Yaml } = {};
    while (position < lines.length) {
      const line = lines[position] as Line;
      if (line.indent < indent) break;
      if (line.indent > indent) throw new Error(`rândul ${line.number}: indentare neașteptată`);
      const match = KEY.exec(line.text);
      if (!match) break;
      const key = (match[1] ?? "").replace(/^["']|["']$/g, "");
      if (Object.hasOwn(out, key))
        throw new Error(`rândul ${line.number}: cheie repetată «${key}»`);
      const value = (match[2] ?? "").trim();
      position++;
      if (value !== "") {
        out[key] = scalar(value, line.number);
        continue;
      }
      const next = lines[position];
      const nested =
        next !== undefined &&
        (next.indent > indent || (next.indent === indent && next.text.startsWith("- ")));
      if (nested && next.text.startsWith("[")) out[key] = flow(next.number);
      else out[key] = nested ? block(next.indent) : "";
    }
    return out;
  }

  const result = lines.length === 0 ? {} : block((lines[0] as Line).indent);
  if (position !== lines.length) {
    throw new Error(`rândul ${(lines[position] as Line).number}: nu am înțeles rândul`);
  }
  return result;
}

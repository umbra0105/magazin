/**
 * Potrivirea regulilor din `.dockerignore`, ca în Docker: calea relativă la context, `*` în interiorul unui segment,
 * `**` peste mai multe segmente, `!` readmite, ultima regulă potrivită decide, iar o regulă care prinde un director
 * prinde și tot ce e în el. Doar pentru testul de arhitectură al pachetului de producție.
 */
export interface IgnoreRule {
  negated: boolean;
  pattern: RegExp;
}

function toRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob.charAt(i);
    if (char === "*" && glob.charAt(i + 1) === "*") {
      if (glob.charAt(i + 2) === "/") {
        out += "(?:[^/]*/)*";
        i += 2;
      } else {
        out += ".*";
        i += 1;
      }
    } else if (char === "*") out += "[^/]*";
    else if (char === "?") out += "[^/]";
    else if ("[]\\".includes(char)) throw new Error(`regulă .dockerignore nesuportată: ${glob}`);
    else out += char.replace(/[.+^${}()|]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

export function parseDockerignore(text: string): IgnoreRule[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const negated = line.startsWith("!");
      const glob = (negated ? line.slice(1) : line).replace(/^\/+/, "").replace(/\/+$/, "");
      return { negated, pattern: toRegExp(glob) };
    });
}

export function isIgnored(path: string, rules: readonly IgnoreRule[]): boolean {
  const parts = path.split("/");
  const prefixes = parts.map((_, index) => parts.slice(0, index + 1).join("/"));
  let ignored = false;
  for (const rule of rules) {
    if (prefixes.some((prefix) => rule.pattern.test(prefix))) ignored = !rule.negated;
  }
  return ignored;
}

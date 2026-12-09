/**
 * Verificare de bună-formare XML 1.0 pentru teste, fără dependențe: caractere permise, etichete închise în ordine, atribute
 * între ghilimele, entități cunoscute. Nu e un parser complet (nu validează DTD); întoarce lista problemelor, goală dacă e bine.
 */
export function xmlProblems(xml: string): string[] {
  const problems: string[] = [];
  // 1. caractere permise de XML 1.0 (fără surogați singuri)
  // eslint-disable-next-line no-control-regex
  const bad = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/.exec(xml);
  if (bad) problems.push(`caracter nepermis U+${bad[0].charCodeAt(0).toString(16).toUpperCase()}`);
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(xml)) {
    problems.push("surogat singur");
  }
  // 2. declarația, apoi exact un element rădăcină
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, "");
  if (body === xml) problems.push("lipsește declarația XML");
  // 3. entități: doar cele cinci predefinite sau numerice
  for (const m of body.matchAll(/&([^;\s<]*);?/g)) {
    const name = m[1] as string;
    if (!/^(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+)$/.test(name) || !m[0].endsWith(";")) {
      problems.push(`entitate necunoscută «&${name}»`);
    }
  }
  // 4. etichete (în afara textului): un `<` sau `>` gol în text ar rupe documentul
  const stack: string[] = [];
  let rest = body;
  let roots = 0;
  while (rest.length > 0) {
    const lt = rest.indexOf("<");
    const text = lt === -1 ? rest : rest.slice(0, lt);
    if (text.includes(">")) problems.push("«>» neescapat în text");
    if (lt === -1) break;
    const gt = rest.indexOf(">", lt);
    if (gt === -1) {
      problems.push("etichetă neînchisă");
      break;
    }
    const tag = rest.slice(lt + 1, gt);
    rest = rest.slice(gt + 1);
    if (tag.startsWith("!--") || tag.startsWith("?")) continue;
    if (tag.startsWith("/")) {
      const name = tag.slice(1).trim();
      const open = stack.pop();
      if (open !== name) problems.push(`închidere «${name}» în loc de «${open ?? "nimic"}»`);
      continue;
    }
    const selfClosing = tag.endsWith("/");
    const inner = selfClosing ? tag.slice(0, -1) : tag;
    const name = /^[A-Za-z_][\w:.-]*/.exec(inner)?.[0];
    if (!name) {
      problems.push(`etichetă fără nume: «<${tag}»`);
      continue;
    }
    const attrs = inner.slice(name.length);
    if (attrs.replace(/\s+[\w:.-]+="[^"<]*"/g, "").trim() !== "") {
      problems.push(`atribute greșite în «<${name}»`);
    }
    if (stack.length === 0) roots += 1;
    if (!selfClosing) stack.push(name);
  }
  if (stack.length > 0) problems.push(`neînchise: ${stack.join(", ")}`);
  if (roots !== 1) problems.push(`${roots} elemente rădăcină`);
  return problems;
}

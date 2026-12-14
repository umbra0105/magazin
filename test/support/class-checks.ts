/**
 * Găsirea verificărilor de clasă pe erori (`instanceof XyzError`), folosită de gărzile de arhitectură. În build-ul de producție
 * aceleași module pot exista în două copii, deci o eroare se recunoaște după cod stabil, nu după clasă.
 */
export interface SourceFile {
  path: string;
  content: string;
}

/** `instanceof` pe orice clasă de eroare, în afară de `Error` (clasa limbajului, aceeași în toate copiile). */
const CLASS_CHECK = /\binstanceof\s+(?!Error\b)[A-Z]\w*Error\b/g;

export function findClassChecks(files: readonly SourceFile[]): string[] {
  return files.flatMap((file) => {
    const code = file.content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    return [...code.matchAll(CLASS_CHECK)].map((match) => `${file.path}: ${match[0]}`);
  });
}

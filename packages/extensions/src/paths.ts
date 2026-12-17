/**
 * Protecții de cale pentru folderul `extensions/` (Faza 19): codul se încarcă doar din interiorul folderului, fără
 * traversare (`..`) și fără legături simbolice sau joncțiuni, în nicio componentă a căii. Se verifică prin `lstat` (nu
 * se urmează legăturile) și, la sfârșit, prin `realpath`: calea reală trebuie să rămână sub rădăcina reală.
 */
import { lstatSync, realpathSync, type Stats } from "node:fs";
import { join, sep } from "node:path";

export class UnsafePathError extends Error {
  readonly code = "PATH_UNSAFE";
}

export function isInside(rootReal: string, candidateReal: string): boolean {
  return (
    candidateReal === rootReal ||
    candidateReal.startsWith(rootReal.endsWith(sep) ? rootReal : rootReal + sep)
  );
}

/** `lstat` fără să urmeze legăturile; aruncă `UnsafePathError` la o legătură simbolică sau o joncțiune. */
export function lstatNoLink(path: string): Stats {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new UnsafePathError("legătură simbolică");
  return stat;
}

/**
 * Calea reală a unui fișier din folderul unei extensii: fiecare componentă trebuie să existe și să nu fie legătură, ultima
 * trebuie să fie fișier, iar calea reală să rămână sub folderul extensiei.
 */
export function resolveEntryFile(extensionDir: string, relative: string): string {
  const extensionReal = realpathSync(extensionDir);
  let current = extensionDir;
  const segments = relative.split("/");
  segments.forEach((segment, index) => {
    current = join(current, segment);
    const stat = lstatNoLink(current);
    const last = index === segments.length - 1;
    if (last && !stat.isFile()) throw new UnsafePathError("intrarea nu e un fișier");
    if (!last && !stat.isDirectory())
      throw new UnsafePathError("componentă de cale care nu e folder");
  });
  const real = realpathSync(current);
  if (!isInside(extensionReal, real))
    throw new UnsafePathError("calea iese din folderul extensiei");
  return real;
}

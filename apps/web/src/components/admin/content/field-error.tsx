/**
 * Erorile de câmp ale formularelor de conținut: serverul le dă pe calea câmpului (`blocks.0.data.title`); câmpul e marcat,
 * mesajul e legat de el, iar focusul merge pe primul câmp greșit.
 */

export type FieldErrors = Readonly<Record<string, string>>;

export const errorId = (path: string): string => `err-${path.replaceAll(".", "-")}`;

export function errorProps(errors: FieldErrors, path: string, describedBy?: string) {
  const invalid = errors[path] !== undefined;
  const ids = [describedBy, invalid ? errorId(path) : undefined].filter(Boolean).join(" ");
  return {
    ...(invalid ? { "aria-invalid": true as const } : {}),
    ...(ids ? { "aria-describedby": ids } : {}),
  };
}

export function FieldError({ errors, path }: { errors: FieldErrors; path: string }) {
  const message = errors[path];
  if (message === undefined) return null;
  return (
    <p id={errorId(path)} data-field-error={path} className="text-label text-tone-problem-fg">
      {message}
    </p>
  );
}

/** După ce React a desenat erorile: focus pe primul control marcat (sau pe primul mesaj). */
export function focusFirstError(container: HTMLElement | null): void {
  window.requestAnimationFrame(() => {
    const target =
      container?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      container?.querySelector<HTMLElement>("[data-field-error]");
    if (!target) return;
    if (!target.matches("input, textarea, select, button")) target.tabIndex = -1;
    target.focus();
  });
}

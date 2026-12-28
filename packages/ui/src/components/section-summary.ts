/**
 * Valoarea principală a unei secțiuni închise pe telefon: primul câmp completat, în ordinea din formular (textul opțiunii
 * alese, textul din câmp sau eticheta casetei bifate). Parolele, fișierele și câmpurile ascunse nu se arată niciodată.
 */
export function sectionSummary(root: ParentNode): string {
  const controls = root.querySelectorAll<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  >("input, select, textarea");
  for (const control of controls) {
    const value = controlValue(control);
    if (value) return value;
  }
  return "";
}

const SHOWN_TYPES = new Set(["text", "number", "email", "tel", "url", "search", ""]);

function controlValue(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  if (control.closest("[data-secret], dialog")) return "";
  if (control.tagName === "SELECT") {
    const select = control as HTMLSelectElement;
    return select.value === "" ? "" : (select.selectedOptions[0]?.textContent ?? "").trim();
  }
  if (control.tagName === "TEXTAREA") return control.value.trim();
  const input = control as HTMLInputElement;
  if (input.type === "checkbox" || input.type === "radio") {
    return input.checked ? (input.labels?.[0]?.textContent ?? "").trim() : "";
  }
  return SHOWN_TYPES.has(input.getAttribute("type") ?? "") ? input.value.trim() : "";
}

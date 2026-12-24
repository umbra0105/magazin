import { expect, type Locator } from "@playwright/test";

/** Lista (`listbox`) a unui câmp cu căutare. */
export async function optionsOf(field: Locator): Promise<Locator> {
  return field.page().locator(`[id="${await field.getAttribute("aria-controls")}"]`);
}

/**
 * Alege dintr-o listă cu căutare: deschide câmpul, scrie numele (dacă e dat) și apasă opțiunea. Se termină când lista s-a
 * închis și câmpul arată alegerea.
 */
export async function pickOption(field: Locator, choice: string | { index: number }) {
  await expect(field).toBeEnabled();
  await field.click();
  const list = await optionsOf(field);
  let option: Locator;
  if (typeof choice === "string") {
    await field.fill(choice);
    option = list.getByRole("option", { name: choice, exact: true });
  } else {
    option = list.getByRole("option").nth(choice.index);
  }
  const label = (await option.innerText()).trim();
  await option.click();
  await expect(list).toBeHidden();
  await expect(field).toHaveValue(label);
}

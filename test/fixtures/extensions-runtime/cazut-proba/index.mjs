// Extensie de comportament DE PROBĂ (Faza 19), proastă pe față: un handler care aruncă și unul care nu se termină niciodată.
// Dovedește că o extensie căzută nu afectează comanda sau cererea clientului. Trăiește în fixture-urile de test.
export default function register(api) {
  api.on("order.placed", () => {
    throw new Error("handler stricat (probă)");
  });
  api.on("order.placed", () => new Promise(() => undefined));
}

/**
 * Câmpurile de imagine din «Aspect» primesc `https://…` sau o cale locală. Pe un magazin deschis pe `http://` (rețeaua de
 * acasă, calculatorul propriu), adresa fișierului încărcat devine cale locală, altfel salvarea ar fi refuzată.
 */
export function savableImageUrl(url: string, origin: string): string {
  return origin.startsWith("http://") && url.startsWith(`${origin}/`)
    ? url.slice(origin.length)
    : url;
}

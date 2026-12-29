"use client";

import { useSyncExternalStore } from "react";

/** Sub `md` (48rem), ca în tokenii adminului. Pe server: `false` (clasele `max-md:` țin așezarea corectă până la hidratare). */
const QUERY = "(max-width: 47.99rem)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

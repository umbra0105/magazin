"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Cea mai lungă amânare pe care o acceptă `setTimeout`. */
const MAX_DELAY = 2_147_000_000;

/**
 * Conținut cu sfârșit: o pagină păstrată în cache poate fi servită o dată și după ce bannerul ei s-a încheiat; din
 * momentul `until` browserul arată `fallback`. Până la hidratare se vede exact ce a trimis serverul.
 */
export function ShownUntil({
  until,
  fallback = null,
  children,
}: {
  until: number;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const left = until - Date.now();
    setExpired(left <= 0);
    if (left <= 0) return;
    const timer = window.setTimeout(() => setExpired(true), Math.min(left, MAX_DELAY));
    return () => window.clearTimeout(timer);
  }, [until]);
  return expired ? fallback : children;
}

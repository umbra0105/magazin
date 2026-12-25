import type { ServiceIcon } from "@ecom/core";

/** Desenele liniare ale serviciilor (24×24, culoarea textului). */
const PATHS: Record<ServiceIcon, string> = {
  design: "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
  build: "M3 20h18M5 20v-5h6v5M13 20v-5h6v5M9 15v-5h6v5",
  finish: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  equipment: "M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM9 15a3 3 0 0 0 3 3",
  light: "M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 2H9s0-1-1-2z",
  deck: "M3 11a9 7 0 0 1 18 0zM12 11v9M8 20h8",
  accessory:
    "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3",
  maintenance: "M14 6a4 4 0 0 0 5 5l-9 9a3 3 0 0 1-4-4l9-9zM7.5 17.5h.01",
  cabin: "M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6",
  other: "M12 4v16M4 12h16",
};

export function ServiceIconDrawing({ icon, className }: { icon: ServiceIcon; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d={PATHS[icon]} />
    </svg>
  );
}

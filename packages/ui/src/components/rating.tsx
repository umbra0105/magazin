import type { HTMLAttributes } from "react";
import { cn } from "../lib/cn";

/**
 * Cât din steaua `star` (1–5) e plină pentru o medie dată în ZECIMI de stea (45 = 4,5), în procente întregi (0–100). Doar
 * aritmetică întreagă (fără `float`): 4,5 înseamnă patru stele pline, a cincea pe jumătate.
 */
export function ratingStarFill(tenths: number, star: number): number {
  const safe = Number.isFinite(tenths) ? Math.round(tenths) : 0;
  return Math.max(0, Math.min(100, safe * 10 - (star - 1) * 100));
}

const STAR_PATH =
  "M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96L12 2.5z";

const SIZE = { sm: "size-4", md: "size-5", lg: "size-6" } as const;

export interface RatingProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  /** Media în zecimi de stea (0–50). */
  tenths: number;
  /**
   * Textul pentru cititoarele de ecran, scris de apelant din mesaje («Evaluare 4,5 din 5, 12 recenzii»). Stelele sunt doar
   * decor: starea nu se transmite prin culoare sau formă.
   */
  label: string;
  /** Text vizibil lângă stele (media, numărul de recenzii); decor pentru cititoarele de ecran (le acoperă `label`). */
  children?: React.ReactNode;
  size?: keyof typeof SIZE;
}

function Star({ fill, size }: { fill: number; size: keyof typeof SIZE }) {
  return (
    <span className={cn("relative inline-block shrink-0", SIZE[size])} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        className="absolute inset-0 size-full text-line-control"
        fill="currentColor"
      >
        <path d={STAR_PATH} />
      </svg>
      {fill > 0 ? (
        <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill}%` }}>
          <svg
            viewBox="0 0 24 24"
            className={cn("text-brand", SIZE[size])}
            fill="currentColor"
            style={{ maxWidth: "none" }}
          >
            <path d={STAR_PATH} />
          </svg>
        </span>
      ) : null}
    </span>
  );
}

/**
 * Stelele unei evaluări (Faza 17b): culorile vin din tokeni de temă (`text-brand` pentru stelele pline, `text-line-control` pentru
 * cele goale) și `currentColor`; steaua jumătate e o umplere parțială. Un singur element `role="img"` cu textul complet.
 */
export function Rating({ tenths, label, children, size = "md", className, ...props }: RatingProps) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn("inline-flex items-center gap-1.5", className)}
      {...props}
    >
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star key={star} fill={ratingStarFill(tenths, star)} size={size} />
        ))}
      </span>
      {children ? <span aria-hidden="true">{children}</span> : null}
    </span>
  );
}

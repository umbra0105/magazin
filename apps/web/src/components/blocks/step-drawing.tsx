import type { StepDrawing } from "@ecom/core";

/**
 * Desenele etapelor (120×120). Liniile în culoarea textului; partea marcată `data-move` e cea care se mișcă ușor cât etapa
 * e pe ecran.
 */
const DRAWINGS: Record<StepDrawing, { still: string[]; move: string[] }> = {
  // o casă și un marcaj de loc
  visit: {
    still: ["M20 80h78", "M28 80V54l20-16 20 16v26", "M42 80V66h12v14"],
    move: [
      "M86 20c-9 0-15 7-15 15 0 11 15 25 15 25s15-14 15-25c0-8-6-15-15-15z",
      "M86 30a5 5 0 1 0 0 10a5 5 0 0 0 0-10z",
    ],
  },
  // o foaie cu rânduri și o bifă
  offer: {
    still: ["M32 20h40l16 16v62H32z", "M72 20v16h16", "M42 50h28M42 62h34M42 74h20"],
    move: ["M80 70a15 15 0 1 0 0 30a15 15 0 0 0 0-30z", "M73 85l5 5 9-10"],
  },
  // un zid în lucru și o mistrie
  build: {
    still: ["M18 62h84v36H18z", "M18 80h84M46 62v18M74 62v18M32 80v18M60 80v18M88 80v18"],
    move: ["M44 44l30-18 10 16-30 8z", "M76 28l8-12 14 8"],
  },
  // o cheie predată și o bifă
  handover: {
    still: ["M34 62a18 18 0 1 0 0 36a18 18 0 0 0 0-36z", "M47 68l37-37M72 43l11 11M82 33l9 9"],
    move: ["M84 66a15 15 0 1 0 0 30a15 15 0 0 0 0-30z", "M77 81l5 5 9-10"],
  },
};

export function StepDrawingArt({ drawing }: { drawing: StepDrawing }) {
  const { still, move } = DRAWINGS[drawing];
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-full"
    >
      {still.map((d) => (
        <path key={d} d={d} />
      ))}
      <g data-move>
        {move.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}

/**
 * Planul unui bazin, desen decorativ (liniile se trasează când ajunge pe ecran, în temele care animează). Desen propriu,
 * fără text; culorile vin din `currentColor`.
 */
export function PoolPlan() {
  const line = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    pathLength: 1,
  } as const;
  return (
    <svg className="sec-plan" viewBox="0 0 320 210" aria-hidden="true" focusable="false">
      {/* conturul bazinului, cu capătul rotunjit */}
      <path {...line} d="M34 34h180a72 72 0 0 1 0 144H34a12 12 0 0 1-12-12V46a12 12 0 0 1 12-12Z" />
      {/* treptele */}
      <path {...line} d="M22 70h36v72H22M36 82h36M36 94h36M36 106h36M36 118h36M36 130h36" />
      {/* liniile de cotă */}
      <path {...line} d="M22 18h264M22 12v12M286 12v12M306 34v144M300 34h12M300 178h12" />
      {/* scurgerea */}
      <circle {...line} fill="currentColor" cx="232" cy="106" r="6" />
    </svg>
  );
}

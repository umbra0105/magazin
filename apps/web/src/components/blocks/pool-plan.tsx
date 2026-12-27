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
    <svg className="sec-plan" viewBox="0 0 400 260" aria-hidden="true" focusable="false">
      {/* conturul și bordura */}
      <path {...line} d="M20 24h360v212H20z" />
      <path {...line} d="M36 40h328v180H36z" />
      {/* scările din colț */}
      <path {...line} d="M36 76h36M36 112h72M72 40v36M108 40v72" />
      {/* linia de adâncime */}
      <path {...line} d="M150 40c20 60 20 120 0 180" />
      {/* filtrarea: conducte și pompă */}
      <path {...line} d="M364 80h24v170H240v-14" />
      <circle {...line} cx="240" cy="220" r="10" />
      {/* apa */}
      <path {...line} d="M180 110c18-8 36-8 54 0s36 8 54 0 36-8 54 0" />
      <path {...line} d="M180 150c18-8 36-8 54 0s36 8 54 0 36-8 54 0" />
    </svg>
  );
}

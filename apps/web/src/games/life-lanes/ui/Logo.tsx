/** Life Lanes wordmark (original): the name over four short coloured lane stripes. */
export function Logo({ height = 56 }: { height?: number }) {
  const cols = ["#f0a632", "#4c7bd9", "#3aa974", "#e0628b"];
  return (
    <svg class="wordmark ll-logo" height={height} viewBox="0 0 220 64" role="img" aria-label="Life Lanes">
      <text x="110" y="38" text-anchor="middle" font-size="34" font-weight="800" fill="currentColor" letter-spacing="1" font-family="'Trebuchet MS', 'Segoe UI', system-ui, sans-serif">Life Lanes</text>
      {cols.map((c, i) => <rect key={c} x={34 + i * 39} y="48" width="33" height="7" rx="3.5" fill={c} />)}
    </svg>
  );
}

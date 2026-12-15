/** Three Tiers wordmark (original): three nested squares beside the name. */
export function Logo({ height = 56 }: { height?: number }) {
  return (
    <svg class="wordmark tt-logo" height={height} viewBox="0 0 250 64" role="img" aria-label="Three Tiers">
      <g fill="none" stroke-width="4">
        <rect x="4" y="6" width="52" height="52" stroke="#e8590c" />
        <rect x="14" y="16" width="32" height="32" stroke="#1c9a9a" />
        <rect x="22" y="24" width="16" height="16" stroke="#4f86b5" />
      </g>
      <text x="66" y="30" font-size="25" font-weight="800" fill="currentColor" letter-spacing="1" font-family="'Avenir Next', 'Segoe UI', system-ui, sans-serif">THREE</text>
      <text x="66" y="56" font-size="25" font-weight="800" fill="#e8590c" letter-spacing="1" font-family="'Avenir Next', 'Segoe UI', system-ui, sans-serif">TIERS</text>
    </svg>
  );
}

/** Skyline wordmark (original): a row of buildings rising out of the letters, the tallest with a spire. */
export function Logo({ height = 56 }: { height?: number }) {
  return (
    <svg class="wordmark sk-logo" height={height} viewBox="0 0 262 64" role="img" aria-label="Skyline">
      <g fill="#ff6a3d">
        <rect x="200" y="20" width="10" height="24" /><rect x="212" y="8" width="12" height="36" /><path d="M218 0 L222 8 H214 Z" />
        <rect x="226" y="16" width="10" height="28" /><rect x="238" y="26" width="12" height="18" />
      </g>
      <text x="4" y="44" font-size="38" textLength="186" lengthAdjust="spacingAndGlyphs" font-weight="800" fill="currentColor" letter-spacing="1" font-family="'Avenir Next', 'Segoe UI', system-ui, sans-serif">SKYLINE</text>
      <rect x="4" y="52" width="246" height="4" rx="2" fill="currentColor" opacity=".85" />
    </svg>
  );
}

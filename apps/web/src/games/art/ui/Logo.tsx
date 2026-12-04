/** Art wordmark (original): a thin gallery frame around the letters, with a red "sold" dot. */
export function Logo({ height = 56 }: { height?: number }) {
  return (
    <svg class="wordmark art-logo" height={height} viewBox="0 0 132 56" role="img" aria-label="Art">
      <rect x="2" y="2" width="112" height="52" fill="none" stroke="currentColor" stroke-width="2.5" />
      <text x="58" y="41" text-anchor="middle" font-size="36" font-weight="700" fill="currentColor" letter-spacing="2" font-family="'Helvetica Neue', Helvetica, Arial, system-ui, sans-serif">ART</text>
      <circle cx="122" cy="44" r="8" fill="#d4351c" />
    </svg>
  );
}

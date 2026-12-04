/** Some Up Ship wordmark (original art): gilded serif lettering over a rising ticker line. */
export function Logo({ height = 56 }: { height?: number }) {
  return (
    <svg class="wordmark sus-logo" height={height} viewBox="0 0 360 80" role="img" aria-label="Some Up Ship">
      <defs><linearGradient id="sl-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe7a1" /><stop offset=".55" stop-color="#e8c15a" /><stop offset="1" stop-color="#a8801f" /></linearGradient></defs>
      <path d="M8 66 L60 52 L96 60 L150 36 L196 46 L250 18 L300 28 L350 8" fill="none" stroke="#4fd18b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".55" />
      <text x="180" y="54" text-anchor="middle" font-size="44" font-weight="700" fill="url(#sl-g)" font-family="Didot, 'Bodoni MT', 'Playfair Display', Georgia, serif" font-style="italic">Some Up Ship</text>
      <text x="180" y="76" text-anchor="middle" font-size="11" fill="#a7b0cc" letter-spacing="5" font-family="'Avenir Next', 'Segoe UI', system-ui, sans-serif">THE GAME OF SHAMELESS BRAGGING</text>
    </svg>
  );
}

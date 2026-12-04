/** Original wordmark for the hub: a gilded game board plus the site name. */
export function HubLogo({ height = 64 }: { height?: number }) {
  return (
    <svg class="wordmark hub-logo" height={height} viewBox="0 0 420 72" role="img" aria-label="Board Games Online">
      <defs>
        <linearGradient id="hl-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe7a1" /><stop offset=".5" stop-color="#e8c15a" /><stop offset="1" stop-color="#a8801f" /></linearGradient>
      </defs>
      <rect x="6" y="6" width="60" height="60" rx="10" fill="#14204a" stroke="url(#hl-gold)" stroke-width="4" />
      <rect x="18" y="18" width="36" height="36" rx="3" fill="none" stroke="url(#hl-gold)" stroke-width="3" />
      <circle cx="18" cy="18" r="6" fill="#c2185b" /><circle cx="54" cy="54" r="6" fill="#3949ab" />
      <rect x="29" y="29" width="14" height="14" rx="3" fill="#fbe7a1" transform="rotate(12 36 36)" /><circle cx="33" cy="33" r="1.6" fill="#14204a" /><circle cx="39" cy="39" r="1.6" fill="#14204a" />
      <text x="82" y="40" font-size="34" font-weight="700" fill="url(#hl-gold)" font-family="Didot, 'Bodoni MT', 'Playfair Display', Georgia, serif">Board Games</text>
      <text x="84" y="63" font-size="16" font-weight="700" fill="#a7b0cc" font-family="'Avenir Next', 'Segoe UI', system-ui, sans-serif" letter-spacing="9">ONLINE</text>
    </svg>
  );
}

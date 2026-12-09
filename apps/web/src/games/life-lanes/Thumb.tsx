/** Hub card art: four coloured lanes looping around a central ring, with a spinner. Original art. */
export function Thumb() {
  const lanes = [["#e0628b", 58, 40], ["#3aa974", 142, 40], ["#4c7bd9", 142, 92], ["#f0a632", 58, 92]] as const;
  return (
    <svg viewBox="0 0 200 132" class="thumb-svg" aria-hidden="true">
      <rect width="200" height="132" fill="#fff8ec" />
      {lanes.map(([c, x, y]) => (
        <g key={c}>
          <circle cx={x} cy={y} r="24" fill="none" stroke={c} stroke-width="7" stroke-dasharray="6 3" />
          <circle cx={x} cy={y} r="9" fill={c} opacity=".25" />
        </g>
      ))}
      <circle cx="100" cy="66" r="16" fill="#fffdf8" stroke="#2c2838" stroke-width="3" />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return <line key={i} x1="100" y1="66" x2={100 + 14 * Math.cos(a)} y2={66 + 14 * Math.sin(a)} stroke="#2c2838" stroke-width="1.4" />;
      })}
      <circle cx="100" cy="66" r="4" fill="#de4a4a" />
      <circle cx="44" cy="62" r="5" fill="#7b4dff" stroke="#fff" stroke-width="2" />
      <circle cx="156" cy="72" r="5" fill="#00a3a3" stroke="#fff" stroke-width="2" />
    </svg>
  );
}

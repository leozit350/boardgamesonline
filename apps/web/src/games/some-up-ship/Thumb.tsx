/** Hub card art: the board ring, the market strip and its needle. Original art. */
export function Thumb() {
  const cols = ["#e6b422", "#3a9d4a", "#37474f", "#7e57c2", "#1e88e5", "#f57c00"];
  const cells: preact.JSX.Element[] = [];
  const n = 9, s = 120 / n;
  for (let i = 0; i < n; i++) {
    const c = i === 0 || i === n - 1 ? "#e8c15a" : cols[i % 6];
    cells.push(<rect key={`t${i}`} x={40 + i * s} y={6} width={s - 1.5} height={s - 1.5} rx="2" fill={c} opacity=".9" />);
    cells.push(<rect key={`b${i}`} x={40 + i * s} y={6 + 120 - s} width={s - 1.5} height={s - 1.5} rx="2" fill={cols[(i + 3) % 6]} opacity=".9" />);
    if (i > 0 && i < n - 1) {
      cells.push(<rect key={`l${i}`} x={40} y={6 + i * s} width={s - 1.5} height={s - 1.5} rx="2" fill={cols[(i + 1) % 6]} opacity=".9" />);
      cells.push(<rect key={`r${i}`} x={40 + 120 - s} y={6 + i * s} width={s - 1.5} height={s - 1.5} rx="2" fill={cols[(i + 4) % 6]} opacity=".9" />);
    }
  }
  return (
    <svg viewBox="0 0 200 132" class="thumb-svg" aria-hidden="true">
      <rect x="38" y="4" width="124" height="124" rx="6" fill="#0c1530" stroke="#e8c15a" stroke-width="1.5" />
      {cells}
      {cols.map((c, i) => <rect key={i} x="64" y={40 + i * 9} width="72" height="6" rx="3" fill={c} />)}
      <line x1="108" y1="34" x2="108" y2="96" stroke="#fbe7a1" stroke-width="2.5" stroke-linecap="round" />
      <circle cx="108" cy="33" r="4" fill="#e8c15a" stroke="#0c1530" stroke-width="1.5" />
      <circle cx="54" cy="112" r="5" fill="#c2185b" stroke="#fff" stroke-width="1.2" />
      <circle cx="146" cy="20" r="5" fill="#6d4c41" stroke="#fff" stroke-width="1.2" />
    </svg>
  );
}

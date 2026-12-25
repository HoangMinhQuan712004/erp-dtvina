/** The outline of a gear wheel as an SVG path. */
export function gear(x: number, y: number, r: number, teeth: number): string {
  const k = Math.PI / teeth;
  const at = (radius: number, angle: number) =>
    `${(x + radius * Math.cos(angle)).toFixed(1)} ${(y + radius * Math.sin(angle)).toFixed(1)}`;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = (i * 2 * Math.PI) / teeth;
    d += `${i ? 'L' : 'M'}${at(r, a - k * 0.55)}L${at(r * 1.17, a - k * 0.32)}L${at(r * 1.17, a + k * 0.32)}L${at(r, a + k * 0.55)}`;
  }
  return `${d}Z`;
}

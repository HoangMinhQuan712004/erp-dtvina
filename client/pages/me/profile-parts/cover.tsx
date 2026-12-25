import type { ReactElement } from 'react';

/** The cover of the head card: the drawing of a mould (two halves, guide pins, gears) in thin lines. */

function gear(x: number, y: number, r: number, teeth: number): string {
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

export function MouldCover(): ReactElement {
  return (
    <div
      aria-hidden
      className='relative h-[84px] overflow-hidden bg-[linear-gradient(100deg,var(--tone-teal-surface),color-mix(in_srgb,var(--primary)_14%,var(--card))_42%,color-mix(in_srgb,var(--primary)_26%,var(--card)))] @[640px]:h-[92px]'
    >
      <svg
        viewBox='0 0 620 104'
        preserveAspectRatio='xMaxYMid slice'
        fill='none'
        stroke='currentColor'
        strokeWidth={1.3}
        className='absolute -top-1.5 -right-[60px] h-[92px] w-[430px] text-[color-mix(in_srgb,var(--primary)_65%,var(--card))] @[640px]:right-0 @[640px]:h-[104px] @[640px]:w-[620px]'
      >
        <g opacity={0.9}>
          {[
            [556, 44, 40, 18],
            [478, 86, 25, 12],
          ].map(([x, y, r, teeth]) => (
            <g key={x}>
              <path d={gear(x, y, r, teeth)} />
              <circle cx={x} cy={y} r={r * 0.62} />
              <circle cx={x} cy={y} r={r * 0.2} />
            </g>
          ))}
        </g>
        <g opacity={0.75}>
          <rect x={226} y={18} width={78} height={70} rx={4} />
          <rect x={326} y={18} width={78} height={70} rx={4} />
          <path d='M304 36h-22a8 8 0 0 0-8 8v18a8 8 0 0 0 8 8h22M326 36h12a8 8 0 0 1 8 8v18a8 8 0 0 1-8 8h-12' />
          <path
            d='M304 26h22M304 80h22M236 26h12M236 80h12M382 26h12M382 80h12'
            strokeWidth={3}
          />
          <path d='M404 53h24M206 53h20' strokeDasharray='5 4' />
        </g>
        <path d='M226 98h178M226 94v8M404 94v8' opacity={0.5} />
      </svg>
    </div>
  );
}

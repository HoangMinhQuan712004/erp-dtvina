import type { ReactElement } from 'react';

import { gear } from './gear.js';

/** The drawing at the right of the banner: a shield with a lock between two gears. */
export function ShieldDrawing({
  className,
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      aria-hidden
      viewBox='0 0 300 110'
      fill='none'
      stroke='currentColor'
      strokeWidth={1.5}
      className={className}
    >
      {[
        [236, 74, 26, 14],
        [64, 84, 18, 12],
      ].map(([x, y, r, teeth]) => (
        <g key={x}>
          <path d={gear(x, y, r, teeth)} />
          <circle cx={x} cy={y} r={r * 0.6} />
        </g>
      ))}
      <path
        d='M150 6l44 15v34c0 27-19 42-44 51-25-9-44-24-44-51V21z'
        className='fill-card/50'
      />
      <path
        d='M150 18l33 11v27c0 20-14 32-33 39-19-7-33-19-33-39V29z'
        opacity={0.55}
      />
      <rect x='134' y='50' width='32' height='26' rx='4' className='fill-card' />
      <path d='M140 50v-8a10 10 0 0 1 20 0v8M150 60v7' />
    </svg>
  );
}

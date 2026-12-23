/** The pictures of the steps of the workshop, ported from the approved mock (cu/k31.py). */
import type { ReactElement } from 'react';

export const MANUFACTURING_ART: Record<string, ReactElement> = {
  sales: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='46'
        cy='88'
        rx='32'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <rect x='14' y='14' width='56' height='70' rx='9' fill='var(--mb-main)' />
      <path
        d='M14 66v9a9 9 0 0 0 9 9h38a9 9 0 0 0 9-9v-9z'
        fill='var(--mb-deep)'
        opacity='.22'
      />
      <rect
        x='21'
        y='23'
        width='42'
        height='54'
        rx='4'
        fill='var(--mb-paper)'
      />
      <path
        d='M31 9h22a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H31a4 4 0 0 1-4-4v-8a4 4 0 0 1 4-4z'
        fill='var(--mb-deep)'
      />
      <rect
        x='35'
        y='14'
        width='14'
        height='4'
        rx='2'
        fill='var(--mb-paper)'
        opacity='.6'
      />
      <path
        d='M27 38l3.500 3.500 6-7M27 53l3.500 3.500 6-7'
        stroke='var(--mb-main)'
        strokeWidth='3.600'
      />
      <path d='M43 39h14M43 54h9' stroke='var(--mb-light)' strokeWidth='4' />
      <path
        d='M53.66 70.62 L70 61.120000000000005 L86.34 70.62 L70 80.12z'
        fill='var(--mb-box)'
      />
      <path d='M53.66 70.62 V80.5 L70 90 V80.12z' fill='var(--mb-box2)' />
      <path d='M86.34 70.62 V80.5 L70 90 V80.12z' fill='var(--mb-box3)' />
      <path
        d='M60.12 66.82000000000001 L76.46000000000001 76.32000000000001 v6.460000000000001 L79.88 80.88 V74.42 L63.54 64.92z'
        fill='var(--mb-paper)'
        opacity='.6'
      />
    </svg>
  ),
  orders: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='48'
        cy='88'
        rx='40'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path d='M14 26h11l3 34H11z' fill='var(--mb-deep)' />
      <path
        d='M8 50l22-14v14l22-14v14l22-14v14h8a5 5 0 0 1 5 5v24a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6z'
        fill='var(--mb-main)'
      />
      <path
        d='M8 74v5a6 6 0 0 0 6 6h67a6 6 0 0 0 6-6v-5z'
        fill='var(--mb-deep)'
        opacity='.25'
      />
      <rect x='19' y='58' width='11' height='10' rx='2' fill='var(--mb-pale)' />
      <rect x='37' y='58' width='11' height='10' rx='2' fill='var(--mb-pale)' />
      <rect
        x='57'
        y='58'
        width='19'
        height='27'
        rx='2.500'
        fill='var(--mb-pale)'
      />
      <path
        d='M57 65h19M57 72h19'
        stroke='var(--mb-light)'
        strokeWidth='2.500'
      />
      <path d='M19 17c0-6 8-4 8-10' stroke='var(--mb-light)' strokeWidth='4' />
    </svg>
  ),
  issue: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='38'
        cy='88'
        rx='30'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <g transform='translate(10 24) scale(1.05)'>
        <path
          d='M8 16c-6 12-8 24-6 36 1 6 6 8 24 8s23-2 24-8c2-12 0-24-6-36z'
          fill='var(--mb-main)'
        />
        <path
          d='M2 46c-.4 2-.3 4 0 6 1 6 6 8 24 8s23-2 24-8c.3-2 .4-4 0-6z'
          fill='var(--mb-deep)'
          opacity='.22'
        />
        <path d='M11 4h30l3 12H8z' fill='var(--mb-main2)' />
        <path
          d='M9 16h34'
          stroke='var(--mb-deep)'
          strokeWidth='3.500'
          opacity='.55'
        />
        <rect
          x='13'
          y='26'
          width='26'
          height='20'
          rx='4'
          fill='var(--mb-paper)'
        />
        <circle cx='21' cy='33' r='3' fill='var(--mb-light)' />
        <circle cx='30' cy='32' r='3' fill='var(--mb-light)' />
        <circle cx='26' cy='40' r='3' fill='var(--mb-light)' />
      </g>
      <path d='M58 28h26' stroke='var(--mb-paper)' strokeWidth='13' />
      <path d='M74 16l12 12-12 12' stroke='var(--mb-paper)' strokeWidth='13' />
      <path d='M58 28h26' stroke='var(--mb-deep)' strokeWidth='7' />
      <path d='M74 16l12 12-12 12' stroke='var(--mb-deep)' strokeWidth='7' />
    </svg>
  ),
  jobCards: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='46'
        cy='88'
        rx='32'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <rect x='12' y='12' width='54' height='70' rx='9' fill='var(--mb-main)' />
      <rect
        x='19'
        y='21'
        width='40'
        height='54'
        rx='4'
        fill='var(--mb-paper)'
      />
      <path
        d='M26 34h26M26 45h18M26 56h12'
        stroke='var(--mb-light)'
        strokeWidth='4'
      />
      <circle cx='66' cy='64' r='22' fill='var(--mb-paper)' />
      <circle cx='66' cy='64' r='18' fill='var(--mb-deep)' />
      <circle cx='66' cy='64' r='12.500' fill='var(--mb-paper)' />
      <path d='M66 56v8l5.500 4' stroke='var(--mb-deep)' strokeWidth='3.800' />
    </svg>
  ),
  receive: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='46'
        cy='88'
        rx='32'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M15.620000000000001 56.339999999999996 L44 39.839999999999996 L72.38 56.339999999999996 L44 72.84z'
        fill='var(--mb-box)'
      />
      <path
        d='M15.620000000000001 56.339999999999996 V73.5 L44 90 V72.84z'
        fill='var(--mb-box2)'
      />
      <path
        d='M72.38 56.339999999999996 V73.5 L44 90 V72.84z'
        fill='var(--mb-box3)'
      />
      <path
        d='M26.84 49.739999999999995 L55.22 66.24 v11.22 L61.16 74.16 V62.94 L32.78 46.44z'
        fill='var(--mb-paper)'
        opacity='.6'
      />
      <circle cx='68' cy='28' r='19' fill='var(--mb-paper)' />
      <circle cx='68' cy='28' r='15.500' fill='var(--mb-main)' />
      <path
        d='M61 28.500l5 5 9.500-10'
        stroke='var(--mb-paper)'
        strokeWidth='4.500'
      />
    </svg>
  ),
  boms: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='48'
        cy='88'
        rx='40'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M48 36v14M20 64V56a6 6 0 0 1 6-6h44a6 6 0 0 1 6 6v8M48 50v14'
        stroke='var(--mb-light)'
        strokeWidth='4.500'
      />
      <rect x='30' y='10' width='36' height='28' rx='5' fill='var(--mb-main)' />
      <path d='M39 20h18M39 28h11' stroke='var(--mb-paper)' strokeWidth='4' />
      <rect x='7' y='62' width='25' height='24' rx='5' fill='var(--mb-box2)' />
      <rect
        x='36'
        y='62'
        width='25'
        height='24'
        rx='5'
        fill='var(--mb-main2)'
      />
      <rect x='65' y='62' width='25' height='24' rx='5' fill='var(--mb-box3)' />
      <path
        d='M14 71h11M43 71h11M72 71h11'
        stroke='var(--mb-paper)'
        strokeWidth='3.500'
        opacity='.85'
      />
    </svg>
  ),
  short: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='44'
        cy='88'
        rx='32'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M14 50l29-17 29 17v27L43 94 14 77z'
        transform='translate(0 -6)'
        fill='var(--mb-paper)'
        stroke='var(--mb-main)'
        strokeWidth='3.500'
        strokeDasharray='6 7'
      />
      <path
        d='M14 44l29 17 29-17M43 61v26'
        stroke='var(--mb-main)'
        strokeWidth='3.500'
        strokeDasharray='6 7'
      />
      <circle cx='70' cy='27' r='20' fill='var(--mb-paper)' />
      <circle cx='70' cy='27' r='16.500' fill='var(--mb-deep)' />
      <path d='M70 18v10' stroke='var(--mb-paper)' strokeWidth='5' />
      <circle cx='70' cy='35.500' r='2.800' fill='var(--mb-paper)' />
    </svg>
  ),
  leftover: (
    <svg
      aria-hidden
      focusable='false'
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='58'
        cy='88'
        rx='30'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <g transform='translate(34 26) scale(1.02)'>
        <path
          d='M8 16c-6 12-8 24-6 36 1 6 6 8 24 8s23-2 24-8c2-12 0-24-6-36z'
          fill='var(--mb-main)'
        />
        <path
          d='M2 46c-.4 2-.3 4 0 6 1 6 6 8 24 8s23-2 24-8c.3-2 .4-4 0-6z'
          fill='var(--mb-deep)'
          opacity='.22'
        />
        <path d='M11 4h30l3 12H8z' fill='var(--mb-main2)' />
        <path
          d='M9 16h34'
          stroke='var(--mb-deep)'
          strokeWidth='3.500'
          opacity='.55'
        />
        <rect
          x='13'
          y='26'
          width='26'
          height='20'
          rx='4'
          fill='var(--mb-paper)'
        />
        <circle cx='21' cy='33' r='3' fill='var(--mb-light)' />
        <circle cx='30' cy='32' r='3' fill='var(--mb-light)' />
        <circle cx='26' cy='40' r='3' fill='var(--mb-light)' />
      </g>
      <path
        d='M14 26h22a12 12 0 0 1 12 12'
        stroke='var(--mb-paper)'
        strokeWidth='13'
      />
      <path d='M24 14L12 26l12 12' stroke='var(--mb-paper)' strokeWidth='13' />
      <path
        d='M14 26h22a12 12 0 0 1 12 12'
        stroke='var(--mb-deep)'
        strokeWidth='7'
      />
      <path d='M24 14L12 26l12 12' stroke='var(--mb-deep)' strokeWidth='7' />
    </svg>
  ),
};

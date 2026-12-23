/** The pictures of the steps of buying, ported line for line from the approved mock (cu/k31.py). */
import type { ReactElement } from 'react';

export const BUY_ART: Record<string, ReactElement> = {
  requests: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='46'
        cy='88'
        rx='30'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M22 12h30l14 14v50a6 6 0 0 1-6 6h-38a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6z'
        fill='var(--mb-paper)'
        stroke='var(--mb-light)'
        strokeWidth='2.500'
      />
      <path d='M52 12v9a5 5 0 0 0 5 5h9z' fill='var(--mb-light)' />
      <rect x='25' y='24' width='18' height='6' rx='3' fill='var(--mb-main)' />
      <path
        d='M26 41h30M26 51h20M26 61h13'
        stroke='var(--mb-light)'
        strokeWidth='4'
      />
      <path
        d='M66.0 45.0L84.2 55.5L84.2 76.5L66.0 87.0L47.8 76.5L47.8 55.5z'
        transform='translate(0 3)'
        fill='var(--mb-box3)'
        stroke='var(--mb-box3)'
        strokeWidth='4'
      />
      <path
        d='M66.0 45.0L84.2 55.5L84.2 76.5L66.0 87.0L47.8 76.5L47.8 55.5z'
        fill='var(--mb-box2)'
        stroke='var(--mb-box2)'
        strokeWidth='4'
      />
      <circle cx='66' cy='66' r='13' fill='var(--mb-box)' />
      <circle cx='66' cy='66' r='7.500' fill='var(--mb-paper)' />
      <path
        d='M59 64a7.500 7.500 0 0 1 11-4'
        stroke='var(--mb-box3)'
        strokeWidth='2.500'
      />
    </svg>
  ),
  orders: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='48'
        cy='88'
        rx='36'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <rect x='24' y='22' width='24' height='26' rx='2' fill='var(--mb-box2)' />
      <rect
        x='33'
        y='22'
        width='6'
        height='12'
        fill='var(--mb-paper)'
        opacity='.7'
      />
      <rect x='50' y='29' width='22' height='20' rx='2' fill='var(--mb-box3)' />
      <rect
        x='58'
        y='29'
        width='6'
        height='9'
        fill='var(--mb-paper)'
        opacity='.6'
      />
      <path
        d='M20 44L33 14M76 44L63 14'
        stroke='var(--mb-paper)'
        strokeWidth='11'
      />
      <path
        d='M20 44L33 14M76 44L63 14'
        stroke='var(--mb-deep)'
        strokeWidth='5.500'
      />
      <path
        d='M12 50h72l-7 30a7 7 0 0 1-7 5.500H26A7 7 0 0 1 19 80z'
        fill='var(--mb-main)'
      />
      <path
        d='M17 72l2 8a7 7 0 0 0 7 5.500h44a7 7 0 0 0 7-5.500l2-8z'
        fill='var(--mb-deep)'
        opacity='.22'
      />
      <rect x='7' y='42' width='82' height='12' rx='5' fill='var(--mb-main2)' />
      <path
        d='M33 62l2 14M48 62v14M63 62l-2 14'
        stroke='var(--mb-paper)'
        strokeWidth='4.500'
        opacity='.9'
      />
    </svg>
  ),
  receipts: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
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
        d='M17.62 56.339999999999996 L46 39.839999999999996 L74.38 56.339999999999996 L46 72.84z'
        fill='var(--mb-box)'
      />
      <path
        d='M17.62 56.339999999999996 V73.5 L46 90 V72.84z'
        fill='var(--mb-box2)'
      />
      <path
        d='M74.38 56.339999999999996 V73.5 L46 90 V72.84z'
        fill='var(--mb-box3)'
      />
      <path
        d='M28.84 49.739999999999995 L57.22 66.24 v11.22 L63.16 74.16 V62.94 L34.78 46.44z'
        fill='var(--mb-paper)'
        opacity='.6'
      />
      <path d='M70 10v30' stroke='var(--mb-paper)' strokeWidth='13' />
      <path d='M58 29l12 12 12-12' stroke='var(--mb-paper)' strokeWidth='13' />
      <path d='M70 10v30' stroke='var(--mb-main)' strokeWidth='7' />
      <path d='M58 29l12 12 12-12' stroke='var(--mb-main)' strokeWidth='7' />
    </svg>
  ),
  invoices: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='44'
        cy='88'
        rx='30'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M17 14l6-5 6 5 6-5 6 5 6-5 6 5 6-5 6 5v66l-6 5-6-5-6 5-6-5-6 5-6-5-6 5-6-5z'
        fill='var(--mb-paper)'
        stroke='var(--mb-light)'
        strokeWidth='2.500'
      />
      <rect x='26' y='23' width='30' height='8' rx='3' fill='var(--mb-main)' />
      <path
        d='M27 42h14M27 52h10M27 62h12'
        stroke='var(--mb-light)'
        strokeWidth='4'
      />
      <path d='M50 42h6M50 52h6' stroke='var(--mb-main2)' strokeWidth='4' />
      <circle cx='68' cy='70.5' r='17' fill='var(--mb-box3)' />
      <circle cx='68' cy='68' r='17' fill='var(--mb-box2)' />
      <circle cx='68' cy='68' r='13' fill='var(--mb-box)' />
      <path
        d='M71.0 60.8V74.1M71.0 69.8a4.500 4.500 0 1 0 0 .1M67.0 62.7h6.2'
        stroke='var(--mb-coin-ink)'
        strokeWidth='2.3'
        fill='none'
      />
    </svg>
  ),
  pay: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='46'
        cy='88'
        rx='36'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <g transform='rotate(-9 46 34)'>
        <rect
          x='17'
          y='16'
          width='58'
          height='34'
          rx='5'
          fill='var(--mb-light)'
        />
        <rect
          x='22'
          y='21'
          width='48'
          height='24'
          rx='3'
          stroke='var(--mb-paper)'
          strokeWidth='2'
        />
        <circle cx='46' cy='33' r='7' fill='var(--mb-paper)' />
      </g>
      <path
        d='M10 40a7 7 0 0 1 7-7h56a7 7 0 0 1 7 7v37a8 8 0 0 1-8 8H18a8 8 0 0 1-8-8z'
        fill='var(--mb-main)'
      />
      <path
        d='M10 70v7a8 8 0 0 0 8 8h54a8 8 0 0 0 8-8v-7z'
        fill='var(--mb-deep)'
        opacity='.25'
      />
      <path
        d='M10 40a7 7 0 0 1 7-7h56a7 7 0 0 1 7 7v2H10z'
        fill='var(--mb-main2)'
      />
      <path
        d='M62 50h22a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H62a10 10 0 0 1 0-20z'
        fill='var(--mb-deep)'
      />
      <circle cx='64' cy='60' r='4.500' fill='var(--mb-box)' />
    </svg>
  ),
  prepaid: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='46'
        cy='88'
        rx='36'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <rect x='12' y='73' width='46' height='13' rx='6' fill='var(--mb-box3)' />
      <rect
        x='12'
        y='71'
        width='46'
        height='11'
        rx='5.500'
        fill='var(--mb-box2)'
      />
      <path
        d='M22 73v7M35 73v7M48 73v7'
        stroke='var(--mb-box3)'
        strokeWidth='2.500'
      />
      <rect x='12' y='60' width='46' height='13' rx='6' fill='var(--mb-box3)' />
      <rect
        x='12'
        y='58'
        width='46'
        height='11'
        rx='5.500'
        fill='var(--mb-box2)'
      />
      <path
        d='M22 60v7M35 60v7M48 60v7'
        stroke='var(--mb-box3)'
        strokeWidth='2.500'
      />
      <rect x='12' y='47' width='46' height='13' rx='6' fill='var(--mb-box3)' />
      <rect
        x='12'
        y='45'
        width='46'
        height='11'
        rx='5.500'
        fill='var(--mb-box2)'
      />
      <path
        d='M22 47v7M35 47v7M48 47v7'
        stroke='var(--mb-box3)'
        strokeWidth='2.500'
      />
      <path
        d='M48 24h32a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H48a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6z'
        fill='var(--mb-paper)'
        stroke='var(--mb-paper)'
        strokeWidth='6'
      />
      <rect x='42' y='22' width='44' height='32' rx='6' fill='var(--mb-main)' />
      <path d='M53 38.500l7 7 14-14' stroke='var(--mb-paper)' strokeWidth='6' />
    </svg>
  ),
  rejects: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='40'
        cy='88'
        rx='30'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M10.48 55.36 L38 39.36 L65.52 55.36 L38 71.36z'
        fill='var(--mb-box)'
      />
      <path d='M10.48 55.36 V72.0 L38 88 V71.36z' fill='var(--mb-box2)' />
      <path d='M65.52 55.36 V72.0 L38 88 V71.36z' fill='var(--mb-box3)' />
      <path
        d='M21.36 48.96 L48.88 64.96 v10.88 L54.64 72.64 V61.76 L27.119999999999997 45.76z'
        fill='var(--mb-paper)'
        opacity='.6'
      />
      <path
        d='M82 30H56a14 14 0 0 0-14 14v2'
        stroke='var(--mb-paper)'
        strokeWidth='13'
      />
      <path d='M71 17l13 13-13 13' stroke='var(--mb-paper)' strokeWidth='13' />
      <path
        d='M82 30H56a14 14 0 0 0-14 14v2'
        stroke='var(--mb-main)'
        strokeWidth='7'
      />
      <path d='M71 17l13 13-13 13' stroke='var(--mb-main)' strokeWidth='7' />
    </svg>
  ),
  refunds: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='48'
        cy='88'
        rx='34'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <rect x='10' y='40' width='70' height='42' rx='7' fill='var(--mb-main)' />
      <rect
        x='16'
        y='46'
        width='58'
        height='30'
        rx='4'
        stroke='var(--mb-light)'
        strokeWidth='2.500'
      />
      <circle cx='45' cy='63.5' r='11' fill='var(--mb-box3)' />
      <circle cx='45' cy='61' r='11' fill='var(--mb-box2)' />
      <circle cx='45' cy='61' r='7' fill='var(--mb-box)' />
      <path
        d='M47.0 56.3V65.0M47.0 62.2a4.500 4.500 0 1 0 0 .1M44.4 57.6h4.0'
        stroke='var(--mb-coin-ink)'
        strokeWidth='1.5'
        fill='none'
      />
      <path
        d='M32 22h36a12 12 0 0 1 12 12v0'
        stroke='var(--mb-paper)'
        strokeWidth='13'
      />
      <path d='M41 11L30 22l11 11' stroke='var(--mb-paper)' strokeWidth='13' />
      <path
        d='M32 22h36a12 12 0 0 1 12 12v0'
        stroke='var(--mb-deep)'
        strokeWidth='7'
      />
      <path d='M41 11L30 22l11 11' stroke='var(--mb-deep)' strokeWidth='7' />
    </svg>
  ),
};

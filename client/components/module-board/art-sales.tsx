/** The pictures of the steps of selling, ported line for line from the approved mock (cu/k31.py). */
import type { ReactElement } from 'react';

export const SALES_ART: Record<string, ReactElement> = {
  quotations: (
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
        d='M26 41h30M26 51h24M26 61h16'
        stroke='var(--mb-light)'
        strokeWidth='4'
      />
      <g transform='rotate(-14 66 62)'>
        <path
          d='M50 50h22a5 5 0 0 1 3.500 1.500l11 11a4 4 0 0 1 0 5.700l-11 11A5 5 0 0 1 72 80.500H50a5 5 0 0 1-5-5V55a5 5 0 0 1 5-5z'
          transform='translate(-2 -2)'
          fill='var(--mb-box2)'
        />
        <path
          d='M50 50h22a5 5 0 0 1 3.500 1.500l11 11'
          transform='translate(-2 -2)'
          stroke='var(--mb-box)'
          strokeWidth='3'
        />
        <circle cx='74' cy='63' r='3.800' fill='var(--mb-paper)' />
        <path
          d='M52 59h12M52 68h9'
          stroke='var(--mb-coin-ink)'
          strokeWidth='3.600'
        />
      </g>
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
  deliveries: (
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
        cy='82'
        rx='42'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M5 26a6 6 0 0 1 6-6h42a6 6 0 0 1 6 6v44H5z'
        fill='var(--mb-main)'
      />
      <path d='M5 60h54v10H5z' fill='var(--mb-deep)' opacity='.25' />
      <path
        d='M11 20h42a6 6 0 0 1 6 6v1H5v-1a6 6 0 0 1 6-6z'
        fill='var(--mb-main2)'
      />
      <rect x='13' y='33' width='38' height='25' rx='3' fill='var(--mb-pale)' />
      <rect
        x='17'
        y='41'
        width='15'
        height='17'
        rx='1.500'
        fill='var(--mb-box2)'
      />
      <rect
        x='22.500'
        y='41'
        width='4'
        height='7'
        fill='var(--mb-paper)'
        opacity='.7'
      />
      <rect
        x='34'
        y='46'
        width='13'
        height='12'
        rx='1.500'
        fill='var(--mb-box3)'
      />
      <rect
        x='38.500'
        y='46'
        width='4'
        height='5'
        fill='var(--mb-paper)'
        opacity='.6'
      />
      <path
        d='M62 34h13a6 6 0 0 1 4.800 2.400L90 50a6 6 0 0 1 1.200 3.600V66a4 4 0 0 1-4 4H62z'
        fill='var(--mb-deep)'
      />
      <path
        d='M67 40h7.500a2 2 0 0 1 1.600.8L83 50.500H67z'
        fill='var(--mb-pale)'
      />
      <rect
        x='85'
        y='58'
        width='6'
        height='5'
        rx='1.500'
        fill='var(--mb-box)'
      />
      <rect x='57' y='62' width='7' height='8' fill='var(--mb-slate)' />
      <circle cx='23' cy='71' r='9.500' fill='var(--mb-slate)' />
      <circle cx='23' cy='71' r='4' fill='var(--mb-paper)' />
      <circle cx='75' cy='71' r='9.500' fill='var(--mb-slate)' />
      <circle cx='75' cy='71' r='4' fill='var(--mb-paper)' />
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
  collect: (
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
  deposits: (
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
  returns: (
    <svg
      viewBox='0 0 96 96'
      aria-hidden
      focusable='false'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
    >
      <ellipse
        cx='56'
        cy='88'
        rx='30'
        ry='4'
        fill='var(--mb-shadow)'
        opacity='.07'
      />
      <path
        d='M30.48 55.36 L58 39.36 L85.52 55.36 L58 71.36z'
        fill='var(--mb-box)'
      />
      <path d='M30.48 55.36 V72.0 L58 88 V71.36z' fill='var(--mb-box2)' />
      <path d='M85.52 55.36 V72.0 L58 88 V71.36z' fill='var(--mb-box3)' />
      <path
        d='M41.36 48.96 L68.88 64.96 v10.88 L74.64 72.64 V61.76 L47.12 45.76z'
        fill='var(--mb-paper)'
        opacity='.6'
      />
      <path
        d='M14 30h26a14 14 0 0 1 14 14v2'
        stroke='var(--mb-paper)'
        strokeWidth='13'
      />
      <path d='M25 17L12 30l13 13' stroke='var(--mb-paper)' strokeWidth='13' />
      <path
        d='M14 30h26a14 14 0 0 1 14 14v2'
        stroke='var(--mb-main)'
        strokeWidth='7'
      />
      <path d='M25 17L12 30l13 13' stroke='var(--mb-main)' strokeWidth='7' />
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

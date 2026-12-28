/**
 * The DT Vina mark (a dark rounded square with a white DT) as vector geometry. The letters are shapes, not text, so no font
 * is needed. index.html and scripts/make-dtv-logo.mjs draw the same paths; keep them in step
 * (tests/project/superb-logo.test.ts). The colours are the logo's own, not theme tokens. The file and the export names keep
 * the core repository's names, so that a merge from it stays small.
 */
export const BRAND_BOLT_VIEW_BOX: string = '0 0 64 64';
/** The ground runs from the first colour at the top to the second at the foot. */
export const BRAND_TILE_COLORS: readonly [top: string, foot: string] = [
  '#2c2c2e',
  '#000',
];
export const BRAND_TILE_PATH: string =
  'M14 0H50A14 14 0 0 1 64 14V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0Z';
export const BRAND_BOLT_PATH: string =
  'M11 19H20C27.7 19 32 24 32 32S27.7 45 20 45H11ZM17 24.6V39.4H20C23.9 39.4 25.8 37 25.8 32S23.9 24.6 20 24.6ZM34.5 19H53V24.7H46.8V45H40.7V24.7H34.5Z';

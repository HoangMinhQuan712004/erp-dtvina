/**
 * The shape of the company logo. The company's own accent colour was removed (owner, 2026-12-15): the accent of the
 * application is the theme's `--primary` and nothing a company sets.
 */

/** Whether a logo is wider than it is tall enough to carry the company's name by itself (a wordmark). */
export function isWideLogo(width: number, height: number): boolean {
  return height > 0 && width / height >= 2.2;
}

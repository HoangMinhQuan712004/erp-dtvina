import type { ReactElement } from 'react';

/**
 * What the application puts under the common tab strip. The AI tabs used to carry a "Bắt đầu" band and a cost note here;
 * the four AI pages now own their content (docs/design/lam-lai-ai-2.md), so nothing is drawn. Kept as the one place a
 * future strip can add something under its tabs, so the layout keeps mounting it.
 */
export function PageStripExtras(): ReactElement | null {
  return null;
}

import type { ReactElement } from 'react';
import { useMatch, useOutlet } from 'react-router';

import { SubsystemHomePage } from './home.js';

/** The route of Tài sản: its overview at its own address, the page below it otherwise (like `CatalogModulePage`). */
export function FixedAssetsPage(): ReactElement {
  const atHome = useMatch('/fixed-assets') !== null;
  const child = useOutlet();
  return atHome ? <SubsystemHomePage /> : <>{child}</>;
}

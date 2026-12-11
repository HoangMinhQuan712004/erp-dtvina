import { useContext, type ReactElement } from 'react';

import { IconTile, type IconTileProps } from '#components/icon-tile';
import { SubsystemToneContext } from '#lib/subsystem-tone';

/**
 * The icon tile of a page's or a record's title. Inside a business subsystem it takes the subsystem's tone, whatever
 * the page passes: a page is declared under one route group but may belong to another subsystem in the menu
 * (`/accounting/payment-entries` is Quỹ và ngân hàng). Elsewhere it keeps `tone`.
 */
export function HeadTile({ tone, ...props }: IconTileProps): ReactElement {
  const subsystem = useContext(SubsystemToneContext);
  return <IconTile {...props} tone={subsystem ?? tone} />;
}

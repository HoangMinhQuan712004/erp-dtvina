import { useEffect, type ReactElement } from 'react';

import { MatrixEditor } from '../matrix-editor.js';
import type { RolePermissionsProps } from './types.js';

/** First cut of the seam: the existing editor until the Lưới and Tổng quan layouts land. */
export function RolePermissions({
  onLayoutChange,
  ...props
}: RolePermissionsProps): ReactElement {
  useEffect(() => onLayoutChange('overview'), [onLayoutChange]);
  return <MatrixEditor {...props} />;
}

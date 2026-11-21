import type { ReactElement } from 'react';

import { UnitForm } from './unit-form.js';

/** `units/:unitId/edit`: the edit dialog over the Organization page. */
export default function UnitEditDialog(): ReactElement {
  return <UnitForm mode='edit' />;
}

import { useCallback, useMemo, type ReactElement } from 'react';

import { RepairFields } from '../../../pages/accounting/assets/repair-fields.js';
import type { ScreenFieldsProps } from '../../../pages/accounting/doc-screen/types.js';
import type { CatalogDraft } from '../../../pages/catalogs/form-model.js';
import { onCompanyClock, untouchedTimes } from './repair.js';

/** The core's form, with its two times on the company's clock. */
export function MachineRepairFields(props: ScreenFieldsProps): ReactElement {
  const { draft, onChange } = props;
  const shown = useMemo(() => onCompanyClock(draft), [draft]);
  const change = useCallback(
    (next: CatalogDraft) => onChange?.(untouchedTimes(draft, shown, next)),
    [draft, onChange, shown],
  );
  return (
    <RepairFields
      {...props}
      draft={shown}
      onChange={onChange ? change : undefined}
    />
  );
}

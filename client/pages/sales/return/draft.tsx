/** The first tab of a drawer over a draft return: the short return form, "Xác nhận" in its bar. */
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import type { RecordPageContextValue } from '#components/record-page/context';
import type { ReactElement } from 'react';

import { textOf } from '../../catalogs/form-model.js';
import type { ReturnType } from './model.js';
import type { ReturnDraftEdit } from './use-draft.js';

/** The first tab of the drawer for such a draft: the form, "Xác nhận" in its bar. */
export function ReturnDraftTab({
  edit,
  type,
  page,
  gate,
}: {
  readonly edit: ReturnDraftEdit;
  readonly type: ReturnType;
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
}): ReactElement {
  const step = useSubmitStep({
    type,
    recordId: textOf(page.bundle.record.id),
    gate,
    onChanged: page.reload,
  });
  return edit.tab(
    page,
    step?.canSubmit
      ? { label: step.label, disabled: step.busy, onSelect: step.send }
      : undefined,
  );
}

import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { PROCESS_DEFERRED_KEY } from './process-config.js';
import { RunResult } from './run-result.js';
import { useProcessBookings } from './use-runs.js';

/**
 * The form of Chạy phân bổ in the order of process_deferred_accounting.json: the type (revenue or expense), the holding account
 * (only once a type is chosen, `depends_on: eval: doc.type`), the posting day, and the stretch of days to book. The four
 * required fields are the band above the tabs (rule 37); the holding account is a group of the property column. Once the document
 * is approved or cancelled, the result of its run stands in the body: the periods it booked.
 */
export function ProcessDeferredFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const { description, draft, onChange, problems, idPrefix, bar, refs, record } =
    props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: PROCESS_DEFERRED_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const status = textOf(record?.status);
  const worked = status === 'approved' || status === 'cancelled';
  const run = useProcessBookings(props.recordId ?? '', worked);
  const chosen = Boolean(draft.values.type);

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      band={['type', 'postingDate', 'startDate', 'endDate']}
      groups={
        chosen
          ? [
              {
                key: 'accounting',
                title: t('accountingDocument.screenGroups.accounting'),
                fields: ['account'],
              },
            ]
          : []
      }
      lines={
        worked ? (
          <RunResult
            bookings={run.bookings}
            loading={run.loading}
            failed={run.failed}
          />
        ) : undefined
      }
      saveLabel={t('accounting.deferred.process.save')}
      bar={bar}
    />
  );
}

import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocGrid,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';

import { useScreenCells } from '../doc-screen/cells.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { PROCESS_DEFERRED_KEY } from './process-config.js';
import { RunResult } from './run-result.js';
import { useDeferredRun } from './use-runs.js';

/**
 * The form of Chạy phân bổ in the order of process_deferred_accounting.json: the type (revenue or expense), the holding account
 * (only once a type is chosen, `depends_on: eval: doc.type`), the posting day, and the stretch of days to book. Once the document
 * is approved or cancelled, the result of its run stands under the fields: the periods it booked and the rows it could not.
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
  const run = useDeferredRun(props.recordId ?? '', worked);
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => ({
    field: path,
    label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
  }));
  const chosen = Boolean(draft.values.type);

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-6'>
          <DocGrid>
            {cells.head('type', { span: 2, required: true })}
            {chosen ? cells.head('account', { span: 2 }) : null}
            {cells.head('postingDate', { span: 2, required: true })}
            {cells.head('startDate', { span: 2, required: true })}
            {cells.head('endDate', { span: 2, required: true })}
          </DocGrid>
          {worked ? (
            <RunResult
              run={run.run}
              loading={run.loading}
              failed={run.failed}
            />
          ) : null}
        </div>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accounting.deferred.process.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.deferred.process.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}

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
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { PROCESS_SUBSCRIPTION_KEY } from './process-config.js';

/**
 * The form of Chạy thuê bao in the order of process_subscription.json: the posting date (required) and the subscription (optional;
 * empty, every subscription that is not cancelled is processed).
 */
export function ProcessSubscriptionFields(
  props: ScreenFieldsProps,
): ReactElement {
  const { t } = useTranslation();
  const { description, draft, onChange, problems, idPrefix, bar, refs } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: PROCESS_SUBSCRIPTION_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => ({
    field: path,
    label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
  }));

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <DocGrid>
          {cells.head('postingDate', { span: 2, required: true })}
          {cells.head('subscription', { span: 2 })}
        </DocGrid>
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
              label: t('accounting.processSubscription.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.processSubscription.saveApprove'),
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

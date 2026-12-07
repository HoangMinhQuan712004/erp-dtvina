import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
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

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      band={['postingDate', 'subscription']}
      saveLabel={t('accounting.processSubscription.save')}
      bar={bar}
    />
  );
}

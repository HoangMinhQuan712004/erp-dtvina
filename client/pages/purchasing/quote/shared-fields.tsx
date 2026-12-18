/** The bar under the request for quotation and the quotation forms. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  DocBar,
  focusDocField,
  type DocError,
} from '#components/document-form';

export interface QuoteBar {
  readonly onSave: () => void;
  readonly busy?: boolean;
  readonly edited: number;
  readonly onDiscard?: () => void;
  readonly pageSaves?: boolean;
}

export function QuoteBarRow({
  bar,
  errors,
  count,
}: {
  readonly bar: QuoteBar;
  readonly errors: readonly DocError[];
  readonly count: number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <DocBar
      shortcuts={!bar.pageSaves}
      edited={bar.edited}
      errors={errors.length}
      onNextError={() => {
        const first = errors[0];
        if (first) focusDocField(first.field, first.reveal);
      }}
      onDiscard={bar.onDiscard}
      busy={bar.busy}
      summary={
        count > 0 ? t('purchasingScreens.lineCount', { count }) : undefined
      }
      primary={{
        label: t('purchasingScreens.saveDraft'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  );
}

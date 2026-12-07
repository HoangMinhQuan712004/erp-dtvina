/* eslint-disable react-refresh/only-export-components -- the file exports a factory that builds the chip; the component itself is private. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/**
 * The type's own state ("Chưa thu", "Đã thanh toán"), a second chip in the record's header beside the document's (rule 1), never
 * a chip in the body. `hide` lists the values the header already says (draft, cancelled).
 */
function OwnState({
  value,
  optionsKey,
  tones,
}: {
  readonly value: string;
  readonly optionsKey: string;
  readonly tones: Readonly<Record<string, Tone>>;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone={tones[value] ?? 'neutral'} size='sm'>
      {t(`${optionsKey}.${value}`, { defaultValue: value })}
    </StatusBadge>
  );
}

/** A `ScreenConfig.stateBadge` for a type whose own state is a choice field with a tone for each value. */
export function ownStateBadge(
  field: string,
  optionsKey: string,
  tones: Readonly<Record<string, Tone>>,
  hide: readonly string[] = ['draft', 'cancelled'],
): (record: Readonly<Record<string, unknown>>) => ReactElement | null {
  return (record) => {
    const raw = record[field];
    const value = typeof raw === 'string' ? raw : '';
    if (!value || hide.includes(value)) return null;
    return <OwnState value={value} optionsKey={optionsKey} tones={tones} />;
  };
}

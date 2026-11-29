import { useTranslation } from '@nocobase/i18n/client';
import { Check } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { ReadOnlyValue, SettingRow } from '#components/settings-form';
import { useListData } from '#hooks/use-list-data';

import { useVoucherTypeTitle } from '../../accounting/repost/type-title.js';
import { settingsHint } from './row-text.js';

const split = (text: string): string[] =>
  text
    .split('\n')
    .map((part) => part.trim())
    .filter(Boolean);

/**
 * `repostAllowedTypes` of Accounts Settings as a multi-choice: one toggle chip per voucher type that posts to the ledger (from
 * `GET accounting/repost/types`), the chosen ones marked. What is saved is the server's own text, one type per line. A viewer
 * who may not read the list still sees the saved types as chips.
 */
export function RepostTypesRow({
  label,
  value,
  saved,
  canUpdate,
  changed,
  error,
  explain,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly saved: string;
  readonly canUpdate: boolean;
  readonly changed: boolean;
  readonly error: string | undefined;
  readonly explain: Parameters<typeof SettingRow>[0]['explain'];
  readonly onChange: (next: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const typeTitle = useVoucherTypeTitle();
  const list = useListData<{
    data: { postable: string[]; allowed: string[] };
  }>('accounting/repost/types', { active: canUpdate });
  const chosen = split(value);
  const postable = list.data?.data.postable ?? [];
  const choices = canUpdate && postable.length ? postable : chosen;
  const toggle = (type: string): void =>
    onChange(
      (chosen.includes(type)
        ? chosen.filter((item) => item !== type)
        : [...chosen, type]
      ).join('\n'),
    );
  const savedTitles = split(saved).map(typeTitle).join(', ');
  return (
    <SettingRow
      id='repostAllowedTypes'
      controlId='settings-repostAllowedTypes'
      label={label}
      hint={settingsHint(t, 'repostAllowedTypes')}
      changed={changed}
      previous={savedTitles || t('accounting.common.none')}
      error={error}
      {...(explain ? { explain } : {})}
      control={
        canUpdate ? (
          <div
            id='settings-repostAllowedTypes'
            role='group'
            aria-label={label}
            className='flex flex-wrap gap-1.5'
          >
            {choices.length ? (
              choices.map((type) => {
                const on = chosen.includes(type);
                return (
                  <button
                    key={type}
                    type='button'
                    aria-pressed={on}
                    className={cn(
                      'inline-flex h-8 items-center gap-1 rounded-full border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11',
                      on
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-input text-muted-foreground hover:bg-muted',
                    )}
                    onClick={() => toggle(type)}
                  >
                    {on ? <Check aria-hidden className='size-3.5' /> : null}
                    {typeTitle(type)}
                  </button>
                );
              })
            ) : (
              <span className='text-sm text-muted-foreground'>
                {t('accounting.repostScreen.setting.none')}
              </span>
            )}
          </div>
        ) : (
          <ReadOnlyValue empty={t('accounting.repostScreen.setting.none')}>
            {savedTitles || undefined}
          </ReadOnlyValue>
        )
      }
    />
  );
}

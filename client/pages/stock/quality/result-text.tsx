import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

/**
 * The result of a check as coloured text (components.md: a status is its own bright colour, never a chip beside a chip): green "Đạt",
 * red "Không đạt"; nothing for a check that has no result yet.
 */
export function ResultText({ value }: { readonly value: string }): ReactElement | null {
  const { t } = useTranslation();
  if (value !== 'Accepted' && value !== 'Rejected') return null;
  return (
    <span
      data-slot='quality-result'
      data-result={value}
      className={
        value === 'Accepted'
          ? 'font-medium text-tone-green-foreground'
          : 'font-medium text-destructive'
      }
    >
      {t(`stockQuality.options.inspectionStatus.${value}`)}
    </span>
  );
}

import { useTranslation } from '@nocobase/i18n/client';
import { BookMarked, FileText } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Badge } from '#components/ui/badge';

import {
  NUMBERING_TONE,
  type ConditionField,
  type ValueLabel,
} from './data.js';
import {
  splitPattern,
  valueText,
  type NumberingCondition,
  type PatternPart,
} from './model.js';

/** The icon of a type by its kind; the kind is also written in a badge, so the icon is never the only sign. */
export function KindTile({
  kind,
  size = 24,
}: {
  readonly kind: 'document' | 'catalog';
  readonly size?: 24 | 32 | 40;
}): ReactElement {
  return (
    <IconTile
      icon={kind === 'catalog' ? BookMarked : FileText}
      tone={NUMBERING_TONE}
      size={size}
    />
  );
}

export function KindBadge({
  kind,
}: {
  readonly kind: 'document' | 'catalog';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Badge variant='outline' className='shrink-0 font-normal'>
      {t(`numbering.admin.kind.${kind}`)}
    </Badge>
  );
}

function partLabel(
  part: PatternPart,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (part.kind === 'counter')
    return t('numbering.admin.editor.codes.counter', { digits: part.digits });
  if (part.kind === 'code')
    return ['YYYY', 'YY', 'MM', 'DD', 'DV'].includes(part.code)
      ? t(`numbering.admin.editor.codes.${part.code}`)
      : t('numbering.admin.editor.codes.unknown');
  return part.text;
}

/**
 * A pattern as it reads: fixed text as it is, each code and the counter as a small-cornered chip (an identity shape,
 * not a status pill) with what it stands for as its accessible name and tooltip. `explain` writes the meaning beside
 * each chip, for the editor.
 */
export function PatternChips({
  pattern,
  explain = false,
  className,
}: {
  readonly pattern: string;
  readonly explain?: boolean;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const parts = splitPattern(pattern);
  return (
    <span
      data-slot='pattern-chips'
      className={cn(
        'inline-flex min-w-0 flex-wrap items-center gap-x-0.5 gap-y-1 font-mono text-sm',
        explain && 'gap-x-1.5 gap-y-2',
        className,
      )}
    >
      {parts.map((part, index) =>
        part.kind === 'text' ? (
          <span key={index} className='whitespace-pre text-foreground'>
            {part.text}
          </span>
        ) : (
          <span
            key={index}
            title={partLabel(part, t)}
            className='inline-flex items-center gap-1'
          >
            <span
              className={cn(
                'rounded-md border px-1 leading-5',
                part.kind === 'counter'
                  ? 'border-tone-orange-border bg-tone-orange-surface text-tone-orange-foreground'
                  : part.kind === 'code' &&
                      ['YYYY', 'YY', 'MM', 'DD', 'DV'].includes(part.code)
                    ? 'border-tone-blue-border bg-tone-blue-surface text-tone-blue-foreground'
                    : 'border-destructive/40 bg-destructive/10 text-destructive',
              )}
            >
              {part.kind === 'counter'
                ? `{${'#'.repeat(part.digits)}}`
                : `{${part.code}}`}
            </span>
            {explain ? (
              <span className='font-sans text-xs text-muted-foreground'>
                {partLabel(part, t)}
              </span>
            ) : (
              <span className='sr-only'>{partLabel(part, t)}</span>
            )}
          </span>
        ),
      )}
    </span>
  );
}

/**
 * "Field is X and Field is one of Y, Z", or the default pattern's "Every other record". Fields read as their titles
 * and values as the names `valueLabel` knows (a unit's or person's name, Yes or No); the key only when unknown.
 */
export function ConditionSummary({
  conditions,
  isDefault,
  fields,
  valueLabel,
}: {
  readonly conditions: readonly NumberingCondition[];
  readonly isDefault: boolean;
  readonly fields?: readonly ConditionField[];
  readonly valueLabel?: ValueLabel;
}): ReactElement {
  const { t } = useTranslation();
  if (isDefault || !conditions.length)
    return (
      <span className='text-muted-foreground'>
        {t('numbering.admin.defaultApplies')}
      </span>
    );
  const titleOf = (name: string) =>
    fields?.find((field) => field.name === name)?.title ??
    (name === 'unitId' || name === 'referenceNo'
      ? t(`numbering.admin.fields.${name}`)
      : name);
  return (
    <span className='flex flex-col gap-0.5'>
      {conditions.map((condition, index) => (
        <span key={index} className='min-w-0 break-words'>
          {index > 0 ? (
            <span className='text-muted-foreground'>
              {t('numbering.admin.conditionAnd')}{' '}
            </span>
          ) : null}
          <span className='font-medium'>{titleOf(condition.field)}</span>{' '}
          <span className='text-muted-foreground'>
            {t(`numbering.admin.ops.${condition.op}`)}
          </span>{' '}
          <span className='font-medium'>
            {valueLabel
              ? (Array.isArray(condition.value)
                  ? (condition.value as readonly string[])
                  : [valueText(condition.value)]
                )
                  .map((value) => valueLabel(condition.field, value))
                  .join(', ')
              : valueText(condition.value)}
          </span>
        </span>
      ))}
    </span>
  );
}

/** In use or stopped: a status, so a pill with its word, never colour alone. */
export function SeriesStatus({
  active,
}: {
  readonly active: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone={active ? 'success' : 'neutral'} size='sm'>
      {t(
        active
          ? 'numbering.admin.status.active'
          : 'numbering.admin.status.inactive',
      )}
    </StatusBadge>
  );
}

import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { Switch } from '#components/ui/switch';

import { METHOD_KEY, type ItemPanel } from '../data.js';
import type { VariantGrid } from './use-variant-grid.js';

/** One row of these side groups: label left, value right, on one line (mock bien-the.html). `stack` puts a long value under its label. */
export function ReadRow({
  label,
  children,
  stack = false,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly stack?: boolean;
}): ReactElement {
  return (
    <div
      className={
        stack
          ? 'flex flex-col gap-0.5 text-[13px]'
          : 'flex items-baseline justify-between gap-3 text-[13px]'
      }
    >
      <span className='min-w-0 text-muted-foreground'>{label}</span>
      <span
        className={
          stack
            ? 'min-w-0 font-medium break-words'
            : 'min-w-0 text-right font-medium'
        }
      >
        {children}
      </span>
    </div>
  );
}

const Note = ({ children }: { readonly children: string }): ReactElement => (
  <p className='text-12 leading-5 text-muted-foreground'>{children}</p>
);

/**
 * The side groups of a template (mock bien-the.html): "Biến thể" (the switch, locked once variants exist, and what it varies by) and
 * "Mã" (the template's code, which the variants' codes are not made from: they come from the numbering page).
 */
export function TemplateSideGroups({
  grid,
  code,
}: {
  readonly grid: VariantGrid;
  readonly code: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex flex-col gap-2' data-slot='template-side'>
      <ReadRow label={t('k57.variants.side.has')}>
        <span className='inline-flex items-center gap-1.5'>
          <Lock aria-hidden className='size-3.5 text-muted-foreground' />
          <Switch
            checked
            disabled
            aria-label={t('k57.variants.side.has')}
            className='disabled:opacity-100'
          />
        </span>
      </ReadRow>
      {grid.variants.length ? <Note>{t('k57.variants.side.locked')}</Note> : null}
      <ReadRow label={t('k57.variants.side.basedOn')}>
        {t('k57.variants.side.byAttribute')}
      </ReadRow>
      <ReadRow label={t('k57.variants.side.attributes')} stack>
        <span className='flex flex-col gap-0.5'>
          {grid.attributes.map((attribute) => (
            <span key={attribute.id}>
              <b>{attribute.name}</b>
              {', '}
              {attribute.numeric
                ? t('k57.variants.side.numeric', {
                    from: attribute.fromRange ?? 0,
                    to: attribute.toRange ?? 0,
                    step: attribute.increment ?? 1,
                  })
                : t('k57.variants.side.values', {
                    count: attribute.values.length,
                  })}
            </span>
          ))}
        </span>
      </ReadRow>
      <ReadRow label={t('k57.variants.side.templateCode')}>
        <span className='font-medium tabular-nums'>{code}</span>
      </ReadRow>
      <Note>{t('k57.variants.side.codeNote')}</Note>
    </div>
  );
}

/**
 * The side groups of a variant: its value of each attribute (locked) and what it takes from the template. Editing the template changes
 * the variants too.
 */
export function VariantSideGroups({
  parent,
  attributes,
  panel,
}: {
  readonly parent: VariantGrid;
  readonly attributes: Readonly<Record<string, string>>;
  readonly panel: ItemPanel;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex flex-col gap-2' data-slot='variant-side'>
      <p className='text-12 font-semibold text-muted-foreground'>
        {t('k57.variants.side.attributesTitle')}
      </p>
      {parent.attributes.map((attribute) => (
        <ReadRow key={attribute.id} label={attribute.name}>
          <span className='inline-flex items-center gap-1.5'>
            <Lock aria-hidden className='size-3.5 text-muted-foreground' />
            {attributes[attribute.id] ?? ''}
          </span>
        </ReadRow>
      ))}
      <p className='pt-2 text-12 font-semibold text-muted-foreground'>
        {t('k57.variants.side.fromTemplate')}
      </p>
      <ReadRow label={t('stockUi.item.facts.group')}>
        {panel.groupName ?? t('stockUi.unset')}
      </ReadRow>
      <ReadRow label={t('stockUi.item.facts.uom')}>
        {panel.uomName ?? t('stockUi.unset')}
      </ReadRow>
      <ReadRow label={t('k57.variants.side.method')}>
        {t(
          `stockUi.methods.${METHOD_KEY[panel.effectiveMethod] ?? panel.effectiveMethod}.label`,
        )}
      </ReadRow>
      <Note>{t('k57.variants.side.followTemplate')}</Note>
    </div>
  );
}

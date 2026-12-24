import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import type { CatalogRefs } from '#components/document-list';
import { ItemPhoto } from '#components/item-photo';
import { useRecordPage } from '#components/record-page/context';
import { AssignmentsBlock } from '#components/record-page/record-assignments';
import { OwnerRow } from '#components/record-page/record-side';
import { useOwnerState } from '#components/record-page/use-owner-state';
import { useFeatureOff } from '#lib/features';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { numberText } from '../../stock/data.js';
import { Pick } from '../item-short.js';
import { useItemSummary } from '../item-summary.js';
import type { CatalogPlace } from '../modules.js';

import type { ItemPageBundle, Overview, PriceEdits } from './data.js';

/** A row of the key fields: its name, then the box, with no border of its own (mock mau-xem-mat-hang, rows of 48). */
function Row({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='grid min-h-[50px] grid-cols-[122px_minmax(0,1fr)] items-center border-t px-[13px] first:border-t-0 [&_[data-slot=catalog-picker]]:w-full [&_[data-slot=catalog-picker]]:border-0 [&_[data-slot=catalog-picker]]:pl-0! [&_[data-slot=catalog-picker]]:font-semibold [&_[data-slot=catalog-picker]]:shadow-none [&_input]:border-0 [&_input]:px-0 [&_input]:text-left [&_input]:shadow-none [&_input::placeholder]:font-normal'>
      <span className='truncate text-muted-foreground'>{label}</span>
      <span className='grid min-w-0 font-semibold'>{children}</span>
    </div>
  );
}

/** Whether the record page is too narrow for the column beside the tabs (its own breakpoint, 48rem of page). */
function useStackedReport(
  report: (stacked: boolean) => void,
): (node: HTMLElement | null) => void {
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const page = node?.closest<HTMLElement>('[data-slot=record-page]');
    if (!page || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => {
      const rem =
        parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      if (page.clientWidth) report(page.clientWidth < 48 * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    return () => observer.disconnect();
  }, [node, report]);
  return setNode;
}

/** The column beside every tab (mock mau-xem-mat-hang): the picture and what is on hand. */
export function ItemLeft({
  id,
  imageFileId,
  overview,
  editable,
  stocked,
  onStacked,
  children,
}: {
  readonly id: string;
  readonly imageFileId: string | null;
  readonly overview: Overview | undefined;
  readonly editable: boolean;
  readonly stocked: boolean;
  readonly onStacked: (stacked: boolean) => void;
  /** The key fields, while there is room for them here. */
  readonly children?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const ref = useStackedReport(onStacked);
  const panel = overview?.panel;
  const priced = panel?.priced !== false;
  const unit = panel?.uomName ?? '';
  return (
    <div
      ref={ref}
      className='grid min-w-0 content-start gap-[18px] text-[14px]'
    >
      <div className='flex min-w-0 items-start gap-3 @min-[48rem]/record:grid @min-[48rem]/record:gap-[18px]'>
        <ItemPhoto
          key={id}
          itemId={id}
          imageFileId={imageFileId}
          locked={!editable}
          large
        />
        {stocked && panel ? (
          <div
            data-slot='item-on-hand'
            className='grid min-w-0 flex-1 gap-[13px] rounded-[14px] border bg-card px-4 py-[15px]'
          >
            <div className='flex flex-wrap items-baseline justify-between gap-2'>
              <span className='text-muted-foreground'>
                {t('itemView.onHand')}
              </span>
              <span className='tabular-nums'>
                <b className='text-[28px] tracking-tight'>
                  {numberText(panel.totalQty, i18n.language, 3)}
                </b>{' '}
                <span className='text-muted-foreground'>{unit}</span>
              </span>
            </div>
            {priced ? (
              <div className='grid gap-[7px] border-t pt-[11px] text-[13px]'>
                <span className='flex justify-between gap-3'>
                  <span className='text-muted-foreground'>
                    {t('itemView.value')}
                  </span>
                  <b className='tabular-nums'>
                    {numberText(panel.totalValue, i18n.language, 0)}
                  </b>
                </span>
                {panel.totalQty > 0 ? (
                  <span className='flex justify-between gap-3'>
                    <span className='text-muted-foreground'>
                      {t('itemView.rate')}
                    </span>
                    <b className='tabular-nums'>
                      {numberText(
                        panel.totalValue / panel.totalQty,
                        i18n.language,
                        2,
                      )}
                    </b>
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** The fields changed most: beside the tabs, or closing "Tổng quan" where there is no room beside (tablet, phone). */
export function ItemKeyFields({
  place,
  overview,
  values,
  refs,
  editable,
  stocked,
  uomLocked,
  prices,
  onValue,
  onPrice,
}: {
  readonly place: CatalogPlace;
  readonly overview: Overview | undefined;
  readonly values: Readonly<Record<string, string>>;
  readonly refs: CatalogRefs | undefined;
  readonly editable: boolean;
  readonly stocked: boolean;
  readonly uomLocked: boolean;
  readonly prices: PriceEdits;
  readonly onValue: (name: string, value: string) => void;
  readonly onPrice: (side: 'buying' | 'selling', value: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { bundle } = useRecordPage();
  // Who is asked to do something with the item: shown once somebody is; "Giao việc" lives under "…".
  const assigned = (bundle.assignments?.length ?? 0) > 0;
  const short = useFeatureOff('fullEntry');
  // "Có trong bảng giá: N", as the old side column had it.
  const [listed] = useItemSummary(
    bundle,
    place,
    (bundle as ItemPageBundle).priceLists,
  );
  const unit = overview?.panel.uomName ?? '';
  const pick = (
    target: 'itemGroup' | 'uom' | 'warehouse',
    name: 'itemGroup' | 'uom' | 'defaultWarehouse',
    label: string,
  ) => {
    const value = values[name] ?? '';
    const shown = refs?.[target]?.[value]?.name;
    return editable ? (
      <Pick
        target={target}
        path={name}
        id={`item-left-${name}`}
        label={label}
        value={value}
        name={shown}
        className='w-full'
        clearable={name === 'defaultWarehouse'}
        // A name longer than the narrow column goes on a second line rather than being cut.
        clamp={2}
        onChange={(next) => onValue(name, next)}
      />
    ) : (
      <span>{shown ?? t('itemView.unset')}</span>
    );
  };
  const price = (side: 'buying' | 'selling', label: string): ReactNode => {
    const stored = overview?.prices?.[side];
    if (!stored?.list) return null;
    return (
      <Row label={label}>
        {editable && stored.editable ? (
          <NumberCell
            id={`item-left-${side}`}
            label={label}
            unit='money'
            value={
              prices[side] ??
              (stored.price === null ? '' : String(stored.price))
            }
            onChange={(next) => onPrice(side, next)}
            placeholder={t('itemView.unset')}
            className='w-full'
          />
        ) : stored.price === null ? (
          <span className='font-normal text-muted-foreground'>
            {t('itemView.unset')}
          </span>
        ) : (
          numberText(stored.price, i18n.language, 2)
        )}
      </Row>
    );
  };
  return (
    <div className='grid min-w-0 content-start gap-[18px] text-[14px]'>
      <div
        data-slot='item-key-fields'
        className='rounded-[14px] border bg-card'
      >
        <Row label={t('itemView.group')}>
          {pick('itemGroup', 'itemGroup', t('itemView.group'))}
        </Row>
        <Row label={t('itemView.uom')}>
          {uomLocked ? (
            <span className='flex items-center justify-between gap-2'>
              {refs?.uom?.[values.uom ?? '']?.name ?? unit}
              <Lock
                className='size-4 text-muted-foreground'
                aria-label={t('itemView.locked')}
              />
            </span>
          ) : (
            pick('uom', 'uom', t('itemView.uom'))
          )}
        </Row>
        {price('buying', t('itemView.buying'))}
        {price('selling', t('itemView.selling'))}
        {stocked ? (
          <Row label={t('itemView.defaultWarehouse')}>
            {pick(
              'warehouse',
              'defaultWarehouse',
              t('itemView.defaultWarehouse'),
            )}
          </Row>
        ) : null}
        {listed ? (
          <Row label={listed.label}>
            <span className='font-normal'>{listed.value ?? listed.text}</span>
          </Row>
        ) : null}
        <OwnerLine />
      </div>
      {assigned && !short ? (
        <div className='rounded-[14px] border bg-card px-3 py-2'>
          <AssignmentsBlock placement='row' />
        </div>
      ) : null}
    </div>
  );
}

/** "Phụ trách", a choice box as the other rows. */
function OwnerLine(): ReactElement | null {
  const { t } = useTranslation();
  const { show } = useOwnerState();
  const short = useFeatureOff('fullEntry');
  return show && !short ? (
    <Row label={t('itemView.owner')}>
      <OwnerRow box />
    </Row>
  ) : null;
}

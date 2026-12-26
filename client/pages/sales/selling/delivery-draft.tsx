import { useTranslation } from '@nocobase/i18n/client';
import { Camera, PackageX, ScanLine } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { useSendRefused } from '#components/approval/send-refused';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { armScanSound, scanBeep } from '#components/scan-beep';
import { ShortNotices } from '#components/short-form';
import { ScanCamera } from '#components/scan-camera';

import type { LineDraft } from '../../catalogs/form-model.js';
import {
  serialsNeeded,
  serialsOf,
  withSerial,
  type MissingSerial,
  type ShortRow,
} from './delivery-serials.js';

/** The amber strip over the lines: which item lacks serials and the button that scans them. */
export function SerialBanner({
  missing,
  onScan,
  framed = false,
}: {
  readonly missing: readonly MissingSerial[];
  readonly onScan: (key: string) => void;
  /** The box for notices of a short form. */
  readonly framed?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const first = missing[0];
  if (!first) return null;
  const left = first.need - first.have;
  if (framed)
    return (
      <ShortNotices
        items={[
          {
            key: 'serial',
            slot: 'serial-banner',
            tone: 'warn',
            title: t('sales.screens.delivery.draft.serialMissing', {
              name: first.name,
              count: left,
            }),
            text: `${t('sales.screens.delivery.draft.serialHint', { count: first.need })}${
              missing.length > 1
                ? ` ${t('sales.screens.delivery.draft.serialOthers', { count: missing.length - 1 })}`
                : ''
            }`,
            actions: (
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => onScan(first.key)}
              >
                <ScanLine aria-hidden />
                {t('sales.screens.delivery.draft.scan')}
              </Button>
            ),
          },
        ]}
      />
    );
  return (
    <div
      data-slot='serial-banner'
      className='flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-tone-amber-border bg-tone-amber-surface px-4 py-3 text-13 text-tone-amber-foreground'
    >
      <ScanLine aria-hidden className='size-4 shrink-0' />
      <p className='min-w-0 flex-1 basis-64'>
        <span className='font-semibold'>
          {t('sales.screens.delivery.draft.serialMissing', {
            name: first.name,
            count: left,
          })}
        </span>{' '}
        {t('sales.screens.delivery.draft.serialHint', { count: first.need })}
        {missing.length > 1
          ? ` ${t('sales.screens.delivery.draft.serialOthers', { count: missing.length - 1 })}`
          : ''}
      </p>
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='bg-background text-foreground pointer-coarse:min-h-11'
        onClick={() => onScan(first.key)}
      >
        <ScanLine aria-hidden />
        {t('sales.screens.delivery.draft.scan')}
      </Button>
    </div>
  );
}

/**
 * "Quét sê-ri" of one line (mock phieu-giao-chi-tiet: one box "Quét mã hoặc gõ sê-ri rồi Enter"), the camera on a touch screen, and
 * the serials taken so far. The serials are written into the line as they come. It does not use the stock vouchers' scan box: that
 * box belongs to the "Mã vạch" switch and reads item codes, so with the switch off (staging) the dialog had no box and no camera
 * (owner, 2026-12-20).
 */
export function SerialDialog({
  row,
  rows,
  name,
  onRows,
  onClose,
}: {
  readonly row: LineDraft;
  readonly rows: readonly LineDraft[];
  readonly name: string;
  readonly onRows: (rows: readonly LineDraft[]) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [last, setLast] = useState('');
  const [camera, setCamera] = useState(false);
  useEffect(() => armScanSound(), []);
  const current = rows.find((one) => one.key === row.key) ?? row;
  const held = serialsOf(current.values.serialNo);
  const need = serialsNeeded(current);
  const left = Math.max(need - held.length, 0);
  // A scanner types the code and Enter into the box; the camera (phones and tablets) hands it over the same way. The code is the
  // serial itself; the server checks it against the stock when the note is confirmed, as on the "Hàng lên xe" scan screen.
  const add = (code: string): void => {
    const text = code.trim();
    if (!text) return;
    setTyped('');
    // A serial already on the line sounds the refusal, so a box passed twice under the camera is noticed.
    if (held.some((one) => one.toLowerCase() === text.toLowerCase())) {
      scanBeep('error');
      return;
    }
    scanBeep('ok');
    onRows(
      rows.map((one) => (one.key === row.key ? withSerial(one, text) : one)),
    );
    setLast(text);
  };
  return (
    <FormDialog
      open
      onClose={onClose}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={ScanLine} tone='blue' />}
          eyebrow={t('sales.screens.delivery.draft.scan')}
          title={name}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('sales.screens.delivery.draft.done'),
            onClick: onClose,
          }}
        />
      }
    >
      <FormSection>
        <div className='flex flex-wrap items-center gap-2'>
          <div className='relative min-w-0 flex-1 basis-56'>
            <ScanLine
              aria-hidden
              className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
            />
            <Input
              autoFocus
              value={typed}
              aria-label={t('sales.screens.delivery.draft.scanOrType')}
              placeholder={t('sales.screens.delivery.draft.scanOrType')}
              className='pl-9 pointer-coarse:h-11'
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                add(typed);
              }}
            />
          </div>
          <Button
            type='button'
            variant={camera ? 'secondary' : 'outline'}
            aria-pressed={camera}
            className='hidden h-11 pointer-coarse:inline-flex'
            onClick={() => setCamera((on) => !on)}
          >
            <Camera aria-hidden />
            {t('k57.camera.button')}
          </Button>
        </div>
        {camera ? (
          // The camera stays open in the dialog and reads one serial after another, so the chips below fill as the boxes pass.
          <div data-slot='scan-frame' className='rounded-xl bg-slate-900 p-2'>
            <ScanCamera inline continuous onCode={add} />
          </div>
        ) : null}
        {last ? (
          <p role='status' className='text-13'>
            {t('sales.screens.delivery.load.justScanned', { serial: last })}{' '}
            {left > 0
              ? t('sales.screens.delivery.draft.serialLeft', { count: left })
              : t('sales.screens.delivery.load.serialDone')}
          </p>
        ) : null}
        <div className='flex flex-wrap items-baseline gap-2 pt-2'>
          <span className='font-semibold'>
            {t('sales.screens.delivery.draft.scanned')}
          </span>
          <span className='text-13 text-muted-foreground tabular-nums'>
            {t('sales.screens.delivery.draft.serialOf', {
              have: held.length,
              need,
            })}
          </span>
        </div>
        <div className='flex flex-wrap gap-1.5 rounded-lg border px-3 py-2'>
          {held.map((serial) => (
            <span
              key={serial}
              className='rounded bg-muted px-1.5 py-0.5 font-mono text-12'
            >
              {serial}
            </span>
          ))}
          {left > 0 ? (
            <span className='rounded border border-dashed px-1.5 py-0.5 font-mono text-12 text-muted-foreground'>
              {t('sales.screens.delivery.draft.serialLeft', { count: left })}
            </span>
          ) : null}
        </div>
      </FormSection>
    </FormDialog>
  );
}

/**
 * The first row whose warehouse holds less than it takes, and the three ways out of it (mock phieu-giao-thieu-ton): deliver what is here
 * and the rest later, take the rest from another warehouse (the row splits in two), or take it all from the other warehouse.
 */
export function ShortagePanel({
  over,
  onCap,
  rows,
  figure,
  onLater,
  onSplit,
  onMove,
  framed = false,
}: {
  /** A line that takes more than its order still waits for: said first, and nothing is split until it is put right. */
  readonly over?: {
    readonly key: string;
    readonly name: string;
    readonly unit: string;
    readonly qty: number;
    readonly left: number;
    /** With the over-delivery allowance. */
    readonly max: number;
  };
  readonly onCap: (key: string, left: number) => void;
  /** The box for notices of a short form: the three ways out as buttons under the sentence. */
  readonly framed?: boolean;
  /** Every line short of goods, in line order; the ways out act on the first. */
  readonly rows: readonly ShortRow[];
  readonly figure: (value: number) => string;
  readonly onLater: (row: ShortRow) => void;
  readonly onSplit: (row: ShortRow) => void;
  readonly onMove: (row: ShortRow) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const refused = useSendRefused();
  const row = rows[0];
  if (over) {
    const said = (key: string): string =>
      t(`sales.screens.delivery.draft.over.${key}`, {
        name: over.name,
        unit: over.unit,
        qty: figure(over.qty),
        left: figure(over.left),
        max: figure(over.max),
      });
    const why =
      over.max > over.left ? `${said('head')} ${said('allow')}` : said('head');
    // Refused at "Xác nhận" this one box says everything: that the draft is saved, why, and the way out (#58).
    const head = refused
      ? `${t(`doc.errors.refused.${refused}`)}. ${why}`
      : why;
    const cap =
      over.left > 0 ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='min-h-8 justify-self-start pointer-coarse:min-h-11'
          onClick={() => onCap(over.key, over.left)}
        >
          {said('cap')}
        </Button>
      ) : null;
    if (framed)
      return (
        <ShortNotices
          items={[
            {
              key: 'over',
              slot: 'over-panel',
              tone: 'danger',
              title: head,
              actions: cap,
            },
          ]}
        />
      );
    return (
      <div
        data-slot='over-panel'
        className='grid gap-3 rounded-lg border border-tone-rose-border bg-tone-rose-surface px-4 py-3 text-13'
      >
        <p className='flex items-start gap-2 font-semibold text-tone-rose-foreground'>
          <PackageX aria-hidden className='mt-0.5 size-4 shrink-0' />
          {head}
        </p>
        {cap}
      </div>
    );
  }
  if (!row) return null;
  // More short lines are named too (#314): three, then how many are left.
  const others = [
    ...rows.slice(1, 3).map((one) =>
      t('sales.screens.delivery.draft.short.headNone', {
        name: one.name,
        from: one.warehouseName,
        unit: one.unit,
        short: figure(one.short),
      }),
    ),
    ...(rows.length > 3
      ? [
          t('sales.screens.delivery.draft.short.more', {
            count: rows.length - 3,
          }),
        ]
      : []),
  ];
  const covers = row.other && row.other.qty >= row.short;
  // "Giao cả N từ kho khác" only when that warehouse holds the whole line, not only what is missing.
  const coversAll = row.other && row.other.qty >= row.qty;
  const words = (key: string, extra: Record<string, unknown> = {}): string =>
    t(`sales.screens.delivery.draft.short.${key}`, {
      name: row.name,
      from: row.warehouseName,
      unit: row.unit,
      short: figure(row.short),
      here: figure(row.onHand),
      qty: figure(row.qty),
      other: row.other?.name ?? '',
      otherQty: figure(row.other?.qty ?? 0),
      ...extra,
    });
  const option = (
    key: string,
    title: string,
    detail: string,
    run: () => void,
  ): ReactElement =>
    framed ? (
      <Button
        key={key}
        type='button'
        variant='outline'
        size='sm'
        className='h-auto min-h-8 whitespace-normal pointer-coarse:min-h-11'
        title={detail}
        onClick={run}
      >
        {title}
      </Button>
    ) : (
      <button
        key={key}
        type='button'
        className={cn(
          'flex min-h-11 min-w-0 flex-col items-start gap-0.5 rounded-lg border bg-card px-3 py-2 text-left text-13',
          'hover:border-primary hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary',
        )}
        onClick={run}
      >
        <span className='flex items-start gap-2 font-semibold'>
          <span
            aria-hidden
            className='mt-0.5 size-4 shrink-0 rounded-full border-2 border-muted-foreground/60'
          />
          {title}
        </span>
        <span className='pl-6 text-muted-foreground'>{detail}</span>
      </button>
    );
  const options = (
    <>
      {/* With nothing on hand there is nothing to deliver now and the rest later. */}
      {row.onHand > 0
        ? option('later', words('later'), words('laterDetail'), () =>
            onLater(row),
          )
        : null}
      {covers && row.onHand > 0
        ? option('split', words('split'), words('splitDetail'), () =>
            onSplit(row),
          )
        : null}
      {coversAll
        ? option('move', words('move'), words('moveDetail'), () => onMove(row))
        : null}
    </>
  );
  const sentence = [
    row.other ? words('head', {}) : words('headNone'),
    ...others,
  ].join(' ');
  const offered = row.onHand > 0 || Boolean(coversAll);
  if (framed)
    return (
      <ShortNotices
        items={[
          {
            key: 'shortage',
            slot: 'shortage-panel',
            tone: 'danger',
            title: sentence,
            actions: offered ? options : undefined,
          },
        ]}
      />
    );
  return (
    <div
      data-slot='shortage-panel'
      className='grid gap-3 rounded-lg border border-tone-rose-border bg-tone-rose-surface px-4 py-3 text-13'
    >
      <p className='flex items-start gap-2 font-semibold text-tone-rose-foreground'>
        <PackageX aria-hidden className='mt-0.5 size-4 shrink-0' />
        {sentence}
      </p>
      {offered ? (
        <div className='grid gap-2 @min-[40rem]:grid-cols-3'>{options}</div>
      ) : null}
    </div>
  );
}

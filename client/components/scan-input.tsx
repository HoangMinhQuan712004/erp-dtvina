import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, CircleCheck, ScanBarcode, Warehouse } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { scanBeep } from '#components/scan-beep';
import { ScanCamera } from '#components/scan-camera';
import { useShortScan } from '#components/short-form/scan-context';
import { Input } from '#components/ui/input';
import { useErpSettings } from '#hooks/use-erp-settings';
import { useFeatureOff } from '#lib/features';

import type { LineDraft } from '../pages/catalogs/form-model.js';
import { applyScan } from './scan-apply.js';

/**
 * The scan box of a voucher (docs/design/kho-ui-k57.md, mục 2b; mock ma-vach.html `?s=phieu`, `phieu-khong-thay`, `phieu-chon`): one box at the
 * head of the lines, its cursor kept, where a scanner or a person types a code and presses Enter. The code is asked of
 * `GET /api/stock/scan` (an item's barcode or code, a batch, a warehouse; the serial numbers join the same answer). A hit adds one to the
 * line of the same item, unit, warehouse and batch, or adds a line; the sentence under the box says which line and what it is now, because
 * the person scanning does not look at the screen each time. A code nothing has turns the box red and keeps the text; a code that names
 * several things shows them to pick from. Shared by the stock entry, the stock count, the purchase receipt and the purchase invoice
 * (and the delivery note later). Off with the "Mã vạch" switch: nothing is drawn.
 */
export interface ScanMatch {
  readonly kind: 'item' | 'batch' | 'warehouse' | 'serial';
  readonly itemCode: string | null;
  readonly itemName: string | null;
  readonly itemNumber: string | null;
  readonly uom: string | null;
  readonly uomName: string | null;
  readonly conversionFactor: number;
  readonly stockUom: string | null;
  readonly barcode: string | null;
  readonly batchNo: string | null;
  readonly serialNo: string | null;
  readonly warehouse: string | null;
  readonly warehouseName: string | null;
  readonly source: string;
}

/** The names of the line's cells in the voucher that uses the box. */
export interface ScanFields {
  readonly item: string;
  readonly qty: string;
  readonly uom: string;
  readonly stockUom?: string;
  readonly conversionFactor?: string;
  readonly warehouse?: string;
  readonly batch?: string;
  readonly barcode?: string;
  readonly scanned?: string;
}

export interface ScanInputProps {
  readonly rows: readonly LineDraft[];
  readonly onRows: (rows: readonly LineDraft[]) => void;
  readonly fields: ScanFields;
  /** What else a scan says about the line it reached (a receipt: what the order still waits for), added after the sentence. */
  readonly after?: (rows: readonly LineDraft[], line: number) => string | undefined;
  /** The warehouse the lines are scanned into; a warehouse code changes it. */
  readonly warehouse?: { readonly id: string; readonly name: string };
  /** The form already shows that warehouse ("Kho nhận chung"): no second line under the box. */
  readonly hideWarehouse?: boolean;
  readonly onWarehouse?: (id: string, name: string) => void;
  /** More values for a line made by a scan (a receipt's order, a count's book quantity). */
  readonly newLine?: (match: ScanMatch) => Readonly<Record<string, string>>;
  /** The quantity a scan adds; one for a unit, the count's own step otherwise. */
  readonly step?: number;
  readonly inStockUnit?: boolean;
  /** Lines that take a scan whatever their warehouse (`applyScan`). */
  readonly anyWarehouse?: (row: LineDraft) => boolean;
  /**
   * Takes a match over from the default (one more on the line of the same item): a delivery note writes a scanned serial number into
   * the line's serials instead. Returns nothing to leave the match to the default.
   */
  readonly apply?: (
    rows: readonly LineDraft[],
    match: ScanMatch,
  ) =>
    | (ReturnType<typeof applyScan> & { readonly text?: string })
    | { readonly error: string }
    | undefined;
  readonly disabled?: boolean;
  /** The count in scan mode: the lines start from the scans alone. */
  readonly note?: string;
  /** What stands in the box as it is typed (a table that also searches by name with it). */
  readonly onType?: (text: string) => void;
  /** The box's own words, over the default ones. */
  readonly hint?: string;
}

type Message =
  | { readonly kind: 'ok' | 'error'; readonly text: string }
  | undefined;

export function ScanInput({
  rows,
  onRows,
  fields,
  warehouse,
  hideWarehouse = false,
  after,
  onWarehouse,
  newLine,
  step = 1,
  inStockUnit = false,
  anyWarehouse,
  apply,
  disabled = false,
  note,
  onType,
  hint: ownHint,
}: ScanInputProps): ReactElement | null {
  const switchedOff = useFeatureOff('itemBarcodes');
  const settings = useErpSettings('stock');
  // The "Hiện ô quét" setting of the stock settings: off (or the switch off) draws nothing.
  const off = switchedOff || settings?.showBarcodeField === false;
  const { t } = useTranslation();
  const short = useShortScan();
  const api = useApiClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>();
  const [choices, setChoices] = useState<readonly ScanMatch[]>([]);
  const [flash, setFlash] = useState(0);
  useEffect(() => onType?.(code), [code, onType]);
  if (off) return null;

  const refocus = (): void => {
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };
  const take = (match: ScanMatch): void => {
    setChoices([]);
    if (match.kind === 'warehouse') {
      if (match.warehouse) onWarehouse?.(match.warehouse, match.warehouseName ?? '');
      setMessage({
        kind: 'ok',
        text: t('k57.scan.warehouse', { name: match.warehouseName ?? '' }),
      });
      setCode('');
      refocus();
      return;
    }
    const done =
      apply?.(rows, match) ??
      applyScan(rows, match, fields, {
        warehouse: warehouse?.id,
        step,
        inStockUnit,
        newLine,
        anyWarehouse,
      });
    // A screen that takes a match over may refuse it, and say why.
    if ('error' in done) {
      scanBeep('error');
      setMessage({ kind: 'error', text: done.error });
      refocus();
      return;
    }
    onRows(done.rows);
    const unit = match.uomName ?? '';
    const more = after?.(done.rows, done.line);
    setMessage({
      kind: 'ok',
      text: (done as { text?: string }).text || `${done.added
        ? t('k57.scan.added', {
            line: done.line,
            name: match.itemName ?? match.itemNumber ?? '',
            qty: done.qty,
            unit,
          })
        : t('k57.scan.counted', {
            line: done.line,
            step: inStockUnit ? step * (match.conversionFactor || 1) : step,
            qty: done.qty,
            unit: inStockUnit ? '' : unit,
          })}${more ? ` ${more}` : ''}`,
    });
    setFlash((value) => value + 1);
    scanBeep('ok');
    setCode('');
    refocus();
  };
  const scan = async (typed?: string): Promise<void> => {
    const text = (typed ?? code).trim();
    if (!text || busy) return;
    setBusy(true);
    setChoices([]);
    try {
      const { data } = await api.request<{
        data: { matches: readonly ScanMatch[] };
      }>({ path: `stock/scan?code=${encodeURIComponent(text)}` });
      const matches = data.matches;
      if (matches.length === 0) {
        scanBeep('error');
        setMessage({ kind: 'error', text: t('k57.scan.notFound', { code: text }) });
      }
      else if (matches.length === 1) take(matches[0]);
      else {
        setChoices(matches);
        setMessage({ kind: 'ok', text: t('k57.scan.several', { count: matches.length }) });
      }
    } catch {
      scanBeep('error');
      setMessage({ kind: 'error', text: t('k57.scan.failed') });
    } finally {
      setBusy(false);
    }
  };
  const failed = message?.kind === 'error';
  const hint =
    ownHint ?? t(short ? 'shortForms.frame.scanHint' : 'k57.scan.placeholder');
  return (
    <div
      data-slot='scan-input'
      data-short-scan={short || undefined}
      className='flex flex-col gap-1.5'
      data-flash={flash}
    >
      <div className='flex flex-wrap items-center gap-2'>
        <div className='relative min-w-0 flex-1 basis-64'>
          <ScanBarcode
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            ref={inputRef}
            value={code}
            disabled={disabled || busy}
            inputMode='text'
            autoComplete='off'
            aria-label={t('k57.scan.label')}
            aria-invalid={failed || undefined}
            placeholder={hint}
            // Cut in a narrow toolbar: whole on hover.
            title={hint}
            className={cn(
              'h-8 pl-10 text-base pointer-coarse:h-11',
              failed && 'border-destructive',
            )}
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void scan();
            }}
          />
          <kbd className='pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground pointer-fine:inline'>
            Enter
          </kbd>
        </div>
        <ScanCamera
          disabled={disabled || busy}
          // A phone's short form holds the camera button only: a code is typed in the camera's box.
          {...(short
            ? { label: t('shortForms.frame.scanButton'), typing: true }
            : {})}
          onCode={(read) => {
            setCode(read);
            void scan(read);
          }}
        />
        {warehouse?.name && !hideWarehouse ? (
          <span className='inline-flex items-center gap-1.5 text-sm text-muted-foreground'>
            <Warehouse aria-hidden className='size-4' />
            {t('k57.scan.into')}
            <span className='font-medium text-foreground'>{warehouse.name}</span>
          </span>
        ) : null}
      </div>
      {note ? <p className='text-sm text-muted-foreground'>{note}</p> : null}
      {message ? (
        <p
          role={failed ? 'alert' : 'status'}
          className={cn(
            'flex items-start gap-2 text-sm',
            failed ? 'text-destructive' : 'text-foreground',
          )}
        >
          {failed ? (
            <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
          ) : (
            <CircleCheck
              aria-hidden
              className='mt-0.5 size-4 shrink-0 text-tone-green-foreground'
            />
          )}
          {message.text}
        </p>
      ) : null}
      {choices.length > 0 ? (
        <ul className='divide-y rounded-lg border bg-card'>
          {choices.map((match, at) => (
            <li key={`${match.source}-${match.itemCode}-${match.batchNo}-${match.warehouse}-${at}`}>
              <button
                type='button'
                className='flex min-h-10 w-full flex-wrap items-baseline gap-x-3 px-3 py-2 text-left text-sm hover:bg-muted pointer-coarse:min-h-11'
                onClick={() => take(match)}
              >
                <span className='font-medium'>
                  {match.kind === 'warehouse'
                    ? match.warehouseName
                    : (match.itemName ?? match.itemNumber)}
                </span>
                <span className='text-muted-foreground'>
                  {t(`k57.scan.source.${match.source}`, {
                    batch: match.batchNo ?? '',
                    serial: match.serialNo ?? '',
                    unit: match.uomName ?? '',
                  })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

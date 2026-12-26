import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Camera,
  CircleAlert,
  CircleCheck,
  ScanBarcode,
  Warehouse,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { useMediaQuery } from '#components/list-detail/layout';
import { AttachCode } from '#components/scan-attach';
import { armScanSound, scanBeep } from '#components/scan-beep';
import { ScanCamera } from '#components/scan-camera';
import { useShortScan } from '#components/short-form/scan-context';
import { ScanScreen } from '#components/scan-screen';
import { useSuggestions, type Suggestion } from '#components/scan-suggestions';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useErpSettings } from '#hooks/use-erp-settings';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../routing/document-view-access.js';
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
  readonly after?: (
    rows: readonly LineDraft[],
    line: number,
  ) => string | undefined;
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
  /** Where a name typed into the box of a short form is looked up: the item options of a voucher's line. */
  readonly searchSource?: string;
  /** The box's own words, over the default ones. */
  readonly hint?: string;
}

const rowNode = (key: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-doc-row="${CSS.escape(key)}"]`);

type Message =
  { readonly kind: 'ok' | 'error'; readonly text: string } | undefined;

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
  searchSource = 'documents/stockEntry/options/items.itemCode',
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
  useEffect(() => armScanSound(), []);

  useEffect(() => onType?.(code), [code, onType]);

  // A short form's box (de-bai-quet-ma): codes wait their turn instead of being lost, a name can be typed, the line reached
  // lights up and Tab goes to its quantity, a phone keeps the camera open, a code nothing has can be given to an item.
  const takeRef = useRef<(match: ScanMatch) => void>(() => undefined);
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const queue = useRef<string[]>([]);
  const running = useRef(false);
  const [last, setLast] = useState<string>();
  const [missing, setMissing] = useState('');
  const [attaching, setAttaching] = useState('');
  const [screen, setScreen] = useState(false);
  const [typedName, setTypedName] = useState('');
  useEffect(() => {
    if (!short) return;
    const timer = window.setTimeout(
      // Digits alone are a scanner or a code: no names are looked for.
      () => setTypedName(/^\d*$/u.test(code) ? '' : code),
      350,
    );
    return () => window.clearTimeout(timer);
  }, [code, short]);
  const mayAttach = useDocumentCan('item', 'update').can;
  const suggestions = useSuggestions(
    searchSource,
    short && typedName === code ? typedName : '',
  );
  // The suggestion the arrow keys stand on; none until one is pressed, so a scanner's Enter reads the code as it is.
  const [active, setActive] = useState(-1);
  const [heldFor, setHeldFor] = useState(typedName);
  if (heldFor !== typedName) {
    setHeldFor(typedName);
    setActive(-1);
  }
  useEffect(() => {
    if (!short || !last) return;
    const node = rowNode(last);
    if (!node) return;
    node.setAttribute('data-scan-hit', '');
    node.scrollIntoView({ block: 'nearest' });
    return () => node.removeAttribute('data-scan-hit');
  }, [short, last, flash]);
  // In a short form's toolbar the box says it is there, so the rules for the buttons beside it need no search.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const actions = rootRef.current?.closest('[data-short-actions]');
    if (off || !short || !actions) return;
    let box: Element = rootRef.current!;
    while (box.parentElement && box.parentElement !== actions)
      box = box.parentElement;
    actions.setAttribute('data-with-scan', '');
    box.setAttribute('data-scan-box', '');
    return () => {
      actions.removeAttribute('data-with-scan');
      box.removeAttribute('data-scan-box');
    };
  }, [off, short]);
  // A tablet's box holds the short words only: the long ones were cut.
  const narrow = useMediaQuery('(min-width: 640px) and (max-width: 899px)');
  if (off) return null;

  const refocus = (): void => {
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };
  const take = (match: ScanMatch): void => {
    setChoices([]);
    if (match.kind === 'warehouse') {
      if (match.warehouse)
        onWarehouse?.(match.warehouse, match.warehouseName ?? '');
      setMessage({
        kind: 'ok',
        text: t('k57.scan.warehouse', { name: match.warehouseName ?? '' }),
      });
      setCode('');
      refocus();
      return;
    }
    const before = rowsRef.current;
    const done =
      apply?.(before, match) ??
      applyScan(before, match, fields, {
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
    rowsRef.current = done.rows;
    onRows(done.rows);
    setLast(done.rows[done.line - 1]?.key);
    const unit = match.uomName ?? '';
    const more = after?.(done.rows, done.line);
    setMessage({
      kind: 'ok',
      text:
        (done as { text?: string }).text ||
        `${
          done.added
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
              })
        }${more ? ` ${more}` : ''}`,
    });
    setFlash((value) => value + 1);
    scanBeep('ok');
    // The box was emptied when the code was taken: what is in it now is the next one.
    if (!screen) refocus();
  };
  takeRef.current = take;
  const lookUp = async (text: string): Promise<readonly ScanMatch[]> =>
    (
      await api.request<{ data: { matches: readonly ScanMatch[] } }>({
        path: `stock/scan?code=${encodeURIComponent(text)}`,
      })
    ).data.matches;
  /**
   * A code that was refused stays in the red box, unless the next one is already being typed. It is left selected, so the next
   * code of a hand scanner replaces it instead of being added to its end.
   */
  const keep = (text: string): void => {
    setCode((held) => held || text);
    window.setTimeout(() => {
      const box = inputRef.current;
      if (box?.value === text) box.select();
    }, 0);
  };
  const one = async (text: string): Promise<void> => {
    setChoices([]);
    setMissing('');
    try {
      const matches = await lookUp(text);
      if (matches.length === 0) {
        scanBeep('error');
        setMessage({
          kind: 'error',
          text: t('k57.scan.notFound', { code: text }),
        });
        setMissing(text);
        keep(text);
      } else if (matches.length === 1) takeRef.current(matches[0]);
      else {
        setChoices(matches);
        setMessage({
          kind: 'ok',
          text: t('k57.scan.several', { count: matches.length }),
        });
      }
    } catch {
      scanBeep('error');
      setMessage({ kind: 'error', text: t('k57.scan.failed') });
      keep(text);
    }
  };
  const scan = async (typed?: string): Promise<void> => {
    const text = (typed ?? code).trim();
    if (!text) return;
    // Every box empties as the code is taken and lets codes wait their turn: two quick scans are neither joined nor lost.
    setCode('');
    setTypedName('');
    queue.current.push(text);
    if (running.current) return;
    running.current = true;
    setBusy(true);
    while (queue.current.length) await one(queue.current.shift()!);
    running.current = false;
    setBusy(false);
  };
  const choose = (one: Suggestion): void => {
    setActive(-1);
    // A lot number is a code of its own: it is read as if scanned.
    if (one.batchNo) void scan(one.batchNo);
    else void pick(one.itemCode, one.code ?? one.name);
  };
  /** A name picked from the suggestions is added as a scan of that item would. */
  const pick = async (id: string, itemCode: string): Promise<void> => {
    setCode('');
    setTypedName('');
    try {
      const matches = await lookUp(itemCode);
      const match = matches.find((each) => each.itemCode === id);
      if (match) takeRef.current(match);
    } catch {
      setMessage({ kind: 'error', text: t('k57.scan.failed') });
    }
  };
  /** Tab right after a scan: the quantity of that line, all selected; Enter there comes back to the box. */
  const toQuantity = (): boolean => {
    if (!short || !last || code) return false;
    const row = rowNode(last);
    const input =
      row?.querySelector<HTMLInputElement>(
        `[data-doc-col="${fields.qty}"] input`,
      ) ?? row?.querySelector<HTMLInputElement>('input[inputmode="decimal"]');
    if (!input) return false;
    input.focus();
    input.select();
    const back = (event: KeyboardEvent): void => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      refocus();
    };
    input.addEventListener('keydown', back, true);
    input.addEventListener(
      'blur',
      () => input.removeEventListener('keydown', back, true),
      { once: true },
    );
    return true;
  };
  const failed = message?.kind === 'error';
  const hint =
    ownHint ??
    t(
      short
        ? narrow
          ? 'shortForms.frame.scanShort'
          : 'shortForms.frame.scanHint'
        : 'k57.scan.placeholder',
    );
  return (
    <div
      ref={rootRef}
      data-slot='scan-input'
      data-short-scan={short || undefined}
      className='relative flex flex-col gap-1.5'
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
            disabled={disabled}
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
            onChange={(event) => {
              setCode(event.target.value);
              // The last code's refusal goes when the next one is being typed.
              if (short && failed) {
                setMessage(undefined);
                setMissing('');
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Tab' && !event.shiftKey && toQuantity()) {
                event.preventDefault();
                return;
              }
              if (
                suggestions.length &&
                (event.key === 'ArrowDown' || event.key === 'ArrowUp')
              ) {
                event.preventDefault();
                const move = event.key === 'ArrowDown' ? 1 : -1;
                setActive((at) =>
                  at < 0 && move < 0
                    ? suggestions.length - 1
                    : (at + move + suggestions.length) % suggestions.length,
                );
                return;
              }
              if (event.key !== 'Enter') return;
              event.preventDefault();
              const chosen = suggestions[active];
              if (chosen && typedName === code) choose(chosen);
              else void scan();
            }}
          />
          <kbd className='pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground pointer-fine:inline'>
            Enter
          </kbd>
        </div>
        {short ? (
          <Button
            type='button'
            variant='outline'
            data-slot='scan-camera'
            disabled={disabled}
            className='hidden h-11 pointer-coarse:inline-flex'
            onClick={() => {
              setMessage(undefined);
              setScreen(true);
            }}
          >
            <Camera aria-hidden />
            {t('shortForms.frame.scanButton')}
          </Button>
        ) : (
          <ScanCamera
            disabled={disabled || busy}
            onCode={(read) => void scan(read)}
          />
        )}
        {warehouse?.name && !hideWarehouse ? (
          <span className='inline-flex items-center gap-1.5 text-sm text-muted-foreground'>
            <Warehouse aria-hidden className='size-4' />
            {t('k57.scan.into')}
            <span className='font-medium text-foreground'>
              {warehouse.name}
            </span>
          </span>
        ) : null}
      </div>
      {note ? <p className='text-sm text-muted-foreground'>{note}</p> : null}
      {suggestions.length && !choices.length ? (
        <ul
          data-slot='scan-suggestions'
          className='absolute inset-x-0 top-full z-30 max-h-64 divide-y overflow-y-auto rounded-lg border bg-popover shadow-lg'
        >
          {suggestions.map((item, at) => (
            <li key={item.key}>
              <button
                type='button'
                aria-current={at === active || undefined}
                className='flex min-h-10 w-full items-center justify-between gap-3 px-3 text-left text-sm hover:bg-muted aria-current:bg-muted pointer-coarse:min-h-11'
                onClick={() => choose(item)}
              >
                <span className='font-medium'>{item.name}</span>
                <span className='text-muted-foreground'>
                  {item.batchNo
                    ? t('k57.scan.source.batch', { batch: item.batchNo })
                    : item.code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
      {short && missing && failed && mayAttach ? (
        <Button
          type='button'
          variant='outline'
          className='self-start pointer-coarse:min-h-11'
          onClick={() => setAttaching(missing)}
        >
          {t('stockShort.scan.attach')}
        </Button>
      ) : null}
      {attaching ? (
        <AttachCode
          code={attaching}
          source={searchSource}
          onClose={() => setAttaching('')}
          onDone={() => {
            const read = attaching;
            setAttaching('');
            setCode('');
            void scan(read);
          }}
        />
      ) : null}
      {screen ? (
        <ScanScreen
          title={
            warehouse?.name
              ? t('stockShort.scan.into', { name: warehouse.name })
              : t('stockShort.scan.title')
          }
          rows={rows}
          fields={fields}
          last={last}
          warehouse={warehouse?.id}
          onUnit={
            inStockUnit
              ? undefined
              : (key, uom, factor) => {
                  const next = rowsRef.current.map((row) =>
                    row.key === key
                      ? {
                          ...row,
                          values: {
                            ...row.values,
                            [fields.uom]: uom,
                            ...(fields.conversionFactor
                              ? { [fields.conversionFactor]: String(factor) }
                              : {}),
                          },
                        }
                      : row,
                  );
                  rowsRef.current = next;
                  onRows(next);
                }
          }
          missing={Boolean(missing && failed)}
          searchSource={searchSource}
          onPick={choose}
          aim={message ? (failed ? 'error' : 'ok') : undefined}
          onCode={(read) => void scan(read)}
          onQty={(key, value) => {
            const next = rowsRef.current.map((row) =>
              row.key === key
                ? { ...row, values: { ...row.values, [fields.qty]: value } }
                : row,
            );
            rowsRef.current = next;
            onRows(next);
          }}
          onClose={() => setScreen(false)}
          message={
            <>
              {message ? (
                <p
                  role={failed ? 'alert' : 'status'}
                  className={cn(
                    'rounded-lg px-3 py-2 text-sm font-medium',
                    failed
                      ? 'bg-destructive/10 text-destructive'
                      : 'bg-tone-green-surface text-tone-green-foreground',
                  )}
                >
                  {message.text}
                </p>
              ) : null}
              {missing && failed && mayAttach ? (
                <Button
                  type='button'
                  variant='outline'
                  className='min-h-11'
                  onClick={() => setAttaching(missing)}
                >
                  {t('stockShort.scan.attach')}
                </Button>
              ) : null}
              {choices.map((match, at) => (
                <Button
                  key={`${match.source}-${at}`}
                  type='button'
                  variant='outline'
                  className='min-h-11 justify-between'
                  onClick={() => take(match)}
                >
                  <span>{match.itemName ?? match.warehouseName}</span>
                  <span className='text-muted-foreground'>
                    {t(`k57.scan.source.${match.source}`, {
                      batch: match.batchNo ?? '',
                      serial: match.serialNo ?? '',
                      unit: match.uomName ?? '',
                    })}
                  </span>
                </Button>
              ))}
            </>
          }
        />
      ) : null}
      {choices.length > 0 ? (
        <ul className='divide-y rounded-lg border bg-card'>
          {choices.map((match, at) => (
            <li
              key={`${match.source}-${match.itemCode}-${match.batchNo}-${match.warehouse}-${at}`}
            >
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

import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import type { CatalogRefs, DescribedField } from '#components/document-list';

import { useRecordReader } from '../../pages/purchasing/shared-hooks.js';
import { DocControl } from '../../pages/accounting/payments/doc-control.js';
import {
  isBlankLine,
  type LineDraft,
} from '../../pages/catalogs/form-model.js';
import { lineTaxName, shortTaxName } from './tax-names.js';

type Detail = { readonly itemRow: unknown; readonly rate: unknown };

// A line counts once it names an item: the empty line waiting at the end may already hold defaults (#214).
const counts = (row: LineDraft) =>
  !isBlankLine(row) && Boolean(row.values.itemCode || row.values.itemName);

/** The tax each line carries itself, by line key. */
const levels = (items: readonly LineDraft[]) =>
  items
    .filter(counts)
    .map((row) => [row.key, row.values.itemTaxTemplate ?? ''] as const);

/** Where the card's title stands above the box, the note starts after the title's words, on their line. */
function afterTitle(note: HTMLElement | null): void {
  const box = note?.parentElement;
  const title = box
    ?.closest('[data-short-total]')
    ?.querySelector(':scope > [data-short-total-label]');
  if (!note || !box || !title) return;
  const words = document.createRange();
  words.selectNodeContents(title);
  // A test document has no layout.
  const text = words.getBoundingClientRect?.();
  const frame = box.getBoundingClientRect();
  if (!text?.width || !frame.width || text.bottom > frame.top + 2) return;
  // Screen pixels back to the style's own: the app may be drawn scaled.
  const scale = box.offsetWidth / frame.width;
  note.style.left = `${Math.max(0, (text.right - frame.left) * scale + 10)}px`;
  // Its words stand level with the title's, however far the title is from the box.
  note.style.transform = '';
  words.selectNodeContents(note.firstChild ?? note);
  const own = words.getBoundingClientRect();
  note.style.transform = `translateY(${((text.top + text.bottom - own.top - own.bottom) / 2) * scale}px)`;
}

/** The whole sentence back, or the short one: `afterTitle` measures the words that show. */
function say(note: HTMLElement | null, short: boolean): void {
  const long = note?.querySelector<HTMLElement>('[data-long]');
  const brief = note?.querySelector<HTMLElement>('[data-brief]');
  if (long) long.hidden = short;
  if (brief) brief.hidden = !short;
}

/** A sentence that would run over a box of the card, or out of it, is said shorter (#274). */
function fit(note: HTMLElement | null): void {
  const card = note?.closest('[data-short-total]');
  if (!note || !card) return;
  const own = note.getBoundingClientRect?.();
  if (!own?.width) return;
  let right = card.getBoundingClientRect().right - 8;
  // "Được khấu trừ" and "Lấy số máy" stand at the right of the same line.
  for (const other of card.querySelectorAll(
    '[data-slot="short-tax"] > label, [data-slot="tax-machine"]',
  )) {
    const box = other.getBoundingClientRect();
    if (box.width && box.top < own.bottom && box.bottom > own.top)
      right = Math.min(right, box.left - 8);
  }
  if (own.right > right) say(note, true);
}

/** The one level every line carries, or '' when they differ or none has its own. */
function commonOf(found: readonly (readonly [string, string])[]): string {
  const first = found[0]?.[1] ?? '';
  return found.every(([, level]) => level === first) ? first : '';
}

/**
 * The "Thuế GTGT" box of a short form's totals: a quick way to set the whole document, never a second tax (#191). It
 * offers the levels of the lines' own "Thuế" column; picking one writes it on every line, clearing it takes every
 * line's tax away with the document's template. Its words are read from the lines.
 */
export function QuickTax({
  field,
  docType,
  id,
  head,
  refs,
  invalid,
  items,
  details,
  onItems,
  onClear,
}: {
  /** The line's own tax field (`itemTaxTemplate`): the box lists exactly what the column lists. */
  readonly field: DescribedField;
  readonly docType: string;
  readonly id: string;
  readonly head: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly invalid?: boolean;
  readonly items: readonly LineDraft[];
  readonly details: readonly Detail[];
  readonly onItems: (items: LineDraft[]) => void;
  /** Every line's level emptied; the form also drops the document's template and its tax rows. */
  readonly onClear: (items: LineDraft[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const record = useRecordReader();
  const api = useApiClient();
  const found = levels(items);
  const common = commonOf(found);
  const [changed, setChanged] = useState<{
    readonly before: ReadonlyMap<string, string>;
    readonly to: string;
    readonly name: string;
    readonly count: number;
  }>();
  const whole = (name: string): string => {
    const rate = shortTaxName(name);
    return /^\d+([.,]\d+)?\s?%$/u.test(rate)
      ? t('shortForms.frame.taxWhole', { rate })
      : rate;
  };
  const byLine = t('shortForms.frame.taxByLine');
  const mixed = new Set(found.map(([, level]) => level).filter(Boolean)).size > 1;
  const words = mixed
    ? byLine
    : lineTaxName(details, found.length, {
        rate: (rate) => t('shortForms.frame.taxWhole', { rate }),
        byLine,
      });
  const write = (level: (key: string) => string): LineDraft[] =>
    items.map((row) =>
      !counts(row)
        ? row
        : {
            ...row,
            values: { ...row.values, itemTaxTemplate: level(row.key) },
          },
    );
  const pick = (next: string): void => {
    setChanged(undefined);
    if (!next) {
      onClear(write(() => ''));
      return;
    }
    const differ = words === byLine;
    const count = found.filter(([, level]) => level !== next).length;
    const before = new Map(found);
    onItems(write(() => next));
    if (!differ || !count) return;
    // The name of what was picked, from the list the box itself offers.
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: `documents/${docType}/options/items.itemTaxTemplate`,
      })
      .then(({ data }) =>
        setChanged({
          before,
          to: next,
          name: shortTaxName(data.find((one) => one.id === next)?.name ?? ''),
          count,
        }),
      )
      .catch(() => undefined);
  };

  // A line added later takes the level the others share, unless its item names its own. Only a line that joins a
  // document already on screen: opening a stored one writes nothing.
  const seen = useRef<ReadonlySet<string> | undefined>(undefined);
  const keys = found.map(([key]) => key).join(' ');
  const latest = useRef({ items, found, onItems });
  useEffect(() => {
    latest.current = { items, found, onItems };
  });
  useEffect(() => {
    const now = latest.current.found;
    const before = seen.current;
    seen.current = new Set(now.map(([key]) => key));
    if (!before?.size) return;
    const added = now.filter(([key, level]) => !before.has(key) && !level);
    if (added.length !== 1 || now.length !== before.size + 1) return;
    const [key] = added[0];
    const shared = commonOf(now.filter(([other]) => other !== key));
    if (!shared) return;
    const item = latest.current.items.find((row) => row.key === key);
    void record('item', item?.values.itemCode ?? '').then((row) => {
      const own = (row?.lines as { taxes?: unknown[] } | undefined)?.taxes;
      if (own?.length) return;
      latest.current.onItems(
        latest.current.items.map((line) =>
          line.key === key && !line.values.itemTaxTemplate
            ? {
                ...line,
                values: { ...line.values, itemTaxTemplate: shared },
              }
            : line,
        ),
      );
    });
  }, [keys, record]);

  // The note goes as soon as a line is changed by hand: its "Hoàn tác" would take that change back too.
  const shown = changed && common === changed.to ? changed : undefined;
  return (
    <div data-slot='tax-box' className='relative grid w-full min-w-0 gap-0.5'>
      <DocControl
        docType={docType}
        field={field}
        line='items'
        id={id}
        // The phone's choosing sheet is headed by this: the tax, not the field "Mẫu thuế và phí".
        label={t('shortForms.frame.taxName')}
        value={common}
        onChange={pick}
        head={head}
        refs={refs}
        invalid={invalid}
        placeholder={words ?? t('shortForms.frame.noTax')}
        nameAs={whole}
        clamp={1}
        className='w-full min-w-0'
      />
      {shown ? (
        <span
          data-slot='tax-changed'
          // A new callback each render, so it measures again once the phone's choosing sheet is gone.
          ref={(node) => {
            say(node, false);
            afterTitle(node);
            fit(node);
          }}
          role='status'
          // Above the box, out of the flow: the box and the figure stay where they are, and a strip 56px high would cut
          // off anything hung below the box (#213).
          className='absolute bottom-full left-0 flex items-center gap-2 pb-0.5 text-13 leading-4 font-normal whitespace-nowrap text-muted-foreground'
        >
          <span data-long>
            {t('shortForms.frame.taxChanged', {
              count: shown.count,
              name: shown.name,
            })}
          </span>
          <span data-brief hidden>
            {t('shortForms.frame.taxChangedShort', { count: shown.count })}
          </span>
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto p-0 text-13 leading-4 text-primary pointer-coarse:-mt-7 pointer-coarse:min-h-11 pointer-coarse:pt-7'
            onClick={() => {
              onItems(write((key) => shown.before.get(key) ?? ''));
              setChanged(undefined);
            }}
          >
            {t('shortForms.frame.taxUndo')}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

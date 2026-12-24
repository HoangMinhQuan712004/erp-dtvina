/**
 * The sheet a line of a phone's short form opens from the bottom (mock mb-moi-dien-thoai): the item, the quantity in one
 * large box with its unit, every other field as label and value, the line's amount, "Xoá dòng" and "Xong".
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';

export interface LineSheetRow {
  readonly key: string;
  readonly label: string;
  /** A figure stands at the end of its row, a word or a choice after the label. */
  readonly figure: boolean;
  readonly content: ReactNode;
  /** A unit after the figure ("%"). */
  readonly suffix?: string;
}

/** A row with nothing to say (a fact a new line does not have) is not drawn. */
function Row({ row }: { readonly row: LineSheetRow }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    const value = box?.lastElementChild;
    if (!box || !value) return;
    const text = (value.textContent ?? '').trim();
    // An empty box says which field it is.
    for (const input of value.querySelectorAll('input'))
      if (!input.placeholder) input.placeholder = row.figure ? '0' : row.label;
    box.style.display =
      value.querySelector('input,button,[role],svg,img') ||
      (text && text !== '-' && text !== '—')
        ? ''
        : 'none';
  });
  return (
    <div ref={ref} data-line-sheet-row data-figure={row.figure || undefined}>
      <span>{row.label}</span>
      <div data-doc-cell data-doc-col={row.key}>
        {row.content}
        {row.suffix ? <i>{row.suffix}</i> : null}
      </div>
    </div>
  );
}

/** What the screen's keyboard covers: iOS Safari lays the keyboard over fixed boxes without resizing them. */
function useKeyboardInset(open: boolean): CSSProperties | undefined {
  const [inset, setInset] = useState<CSSProperties>();
  useEffect(() => {
    const viewport = typeof window !== 'undefined' && window.visualViewport;
    if (!open || !viewport) return;
    const read = (): void => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      setInset(
        covered > 80
          ? { bottom: covered, maxHeight: viewport.height - 8 }
          : undefined,
      );
      document.activeElement
        ?.closest('[data-line-sheet]')
        ?.querySelector(':focus')
        ?.scrollIntoView({ block: 'nearest' });
    };
    read();
    viewport.addEventListener('resize', read);
    viewport.addEventListener('scroll', read);
    return () => {
      viewport.removeEventListener('resize', read);
      viewport.removeEventListener('scroll', read);
      setInset(undefined);
    };
  }, [open]);
  return inset;
}

export function LineSheet({
  title,
  head,
  descriptionRef,
  quantity,
  rows,
  amount,
  error,
  onRemove,
  onClose,
}: {
  readonly title: string;
  /** The item: its picture, the picker and the line under the name. */
  readonly head: ReactNode;
  /** Where the item cell puts the line's description, as one more row. */
  readonly descriptionRef: (node: HTMLDivElement | null) => void;
  readonly quantity: {
    readonly key: string;
    readonly label: string;
    readonly required?: boolean;
    readonly content: ReactNode;
    readonly unit?: ReactNode;
  } | null;
  readonly rows: readonly LineSheetRow[];
  readonly amount: { readonly label: string; readonly content: ReactNode } | null;
  readonly error?: string;
  readonly onRemove?: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const popup = useRef<HTMLDivElement>(null);
  const inset = useKeyboardInset(true);
  return (
    <Sheet open onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent
        ref={popup}
        side='bottom'
        showCloseButton={false}
        data-line-sheet
        style={inset}
        // The quantity is what a tap on a line is for: the cursor goes there.
        initialFocus={() =>
          popup.current?.querySelector<HTMLElement>(
            '[data-line-sheet-qty] input',
          ) ?? popup.current
        }
      >
        <span aria-hidden data-line-sheet-handle />
        <SheetTitle className='sr-only'>{title}</SheetTitle>
        <div data-line-sheet-body>
          <div data-line-sheet-head>{head}</div>
          {quantity ? (
            <div data-line-sheet-qty data-doc-col={quantity.key}>
              <span>
                {quantity.label}
                {quantity.required ? <b aria-hidden> *</b> : null}
              </span>
              <div>
                <div data-doc-cell>{quantity.content}</div>
                {quantity.unit ? (
                  <div data-line-sheet-unit>{quantity.unit}</div>
                ) : null}
              </div>
            </div>
          ) : null}
          <div data-line-sheet-rows>
            {rows.map((row) => (
              <Row key={row.key} row={row} />
            ))}
            <div ref={descriptionRef} data-line-sheet-description />
          </div>
          {amount ? (
            <div data-line-sheet-amount>
              <span>{amount.label}</span>
              <b>{amount.content}</b>
            </div>
          ) : null}
          {error ? <p data-line-sheet-error>{error}</p> : null}
        </div>
        <div data-line-sheet-foot>
          {onRemove ? (
            <Button type='button' variant='outline' onClick={onRemove}>
              {t('shortForms.frame.removeLine')}
            </Button>
          ) : null}
          <Button type='button' onClick={onClose}>
            {t('shortForms.frame.lineDone')}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

import { CutText } from '#components/cut-text';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { ReadRow } from '#components/record-frame/groups';

import { AllowHead } from './allow-on-submit.js';
import { useAllowOnSubmit } from './allow-on-submit-context.js';

/**
 * A field of the head an approved invoice may still change (`allow_on_submit`): the input when it has a value or has been
 * opened, the dashed box with a hint while it is empty (record-layout.md rule 15), plain text for a person who may not change it.
 */
export function AllowRow({
  name,
  read,
  label: given,
  hideEmpty = false,
}: {
  /** An empty field is not drawn at all (the screen has no use for the dashed box, e.g. Bán hàng without Kế toán). */
  readonly hideEmpty?: boolean;
  /** The row's name when the screen calls the field otherwise. */
  readonly label?: string;
  readonly name: string;
  readonly read: () => ReactNode;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const allow = useAllowOnSubmit();
  const [open, setOpen] = useState(false);
  // The row stands vertical only when its label and its box do not fit one row (8rem label track + gap + the box): measured,
  // not guessed, so a short label with a short box stays on one row and a long one gets the whole column under the label.
  const rootRef = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = (): void => {
      const label = root.querySelector<HTMLElement>('[data-slot=cut-text]');
      const box = root.querySelector<HTMLElement>(
        '[data-slot=allow-empty],[data-slot=allow-value]',
      );
      const inner = box?.firstElementChild as HTMLElement | null | undefined;
      if (!label) return setStacked(false);
      // The input is open: the row keeps the shape it had, so a long label is not cut while typing.
      if (!box || !inner) return;
      const LABEL_TRACK = 128;
      const GAP = 8;
      const BOX_PADDING = 24;
      setStacked(
        label.scrollWidth > LABEL_TRACK ||
          inner.scrollWidth + BOX_PADDING >
            root.clientWidth - LABEL_TRACK - GAP,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  });
  const found = allow?.spec.head.find((item) => item.key === name);
  if (!allow || !found) return null;
  const label = given ?? allow.label(name);
  const value = allow.head(found);
  // A switch that is off is empty too: it is not drawn as a switch while reading (rule 18), the dashed box opens it (rule 15).
  const empty = !value;
  const shown = read();
  if (hideEmpty && empty && !open) return null;
  if (!allow.canUpdate) {
    return shown ? (
      <ReadRow name={name} label={label}>
        {shown}
      </ReadRow>
    ) : null;
  }
  const hint = t(
    found.kind === 'switch'
      ? 'accountingInvoice.allowSwitchHint'
      : found.kind === 'date'
        ? 'accountingInvoice.allowDateHint'
        : found.kind === 'text'
          ? 'accountingInvoice.allowTypeHint'
          : label.length > 16
            ? 'accountingInvoice.allowPickShort'
            : 'accountingInvoice.allowPickHint',
    { name: label.toLocaleLowerCase(i18n.language) },
  );
  return (
    <div
      ref={rootRef}
      data-slot='doc-field'
      data-doc-field={name}
      data-allow-stacked={stacked || undefined}
    >
      <CutText
        text={label}
        lines={1}
        as='div'
        className='doc-field-head text-[13px]'
      />
      <div className='min-w-0'>
        {empty && !open ? (
          <button
            type='button'
            data-slot='allow-empty'
            title={label}
            className='ml-auto [[data-allow-stacked]_&]:ml-0 flex min-h-8 max-w-full items-center rounded-md border border-dashed px-2.5 text-[13px] font-normal text-muted-foreground hover:bg-muted pointer-coarse:min-h-11'
            onClick={() => setOpen(true)}
          >
            <CutText lines={1} text={hint} />
          </button>
        ) : !open && shown ? (
          // A field that has a value reads as the value (rule 28); a press turns it into the input (the bar then offers "Cập nhật").
          <button
            type='button'
            data-slot='allow-value'
            className='ml-auto [[data-allow-stacked]_&]:ml-0 [[data-allow-stacked]_&]:text-left flex min-h-8 max-w-full items-center rounded-md px-0 text-right pointer-coarse:min-w-11 text-[13px] font-medium hover:bg-muted pointer-coarse:min-h-11'
            onClick={() => setOpen(true)}
          >
            <span className='min-w-0 truncate'>{shown}</span>
          </button>
        ) : (
          <AllowHead name={name} />
        )}
      </div>
    </div>
  );
}

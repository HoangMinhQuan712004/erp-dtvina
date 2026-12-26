import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { useSendRefused } from '#components/approval/send-refused';

import { focusDocField } from './focus-field.js';

export interface DocError {
  /** The `name` of the `DocField` (or the id of the row) the error belongs to. */
  readonly field: string;
  /** What the link says ("Khách hàng: chọn khách hàng"). */
  readonly label: string;
  /** Opens the fold or the row strip that holds the field before it is scrolled to. */
  readonly reveal?: () => void;
}

/** "Khách hàng: Chọn khách hàng." says the box twice: a sentence that names its box stands alone. */
function once(label: string): string {
  const cut = label.indexOf(': ');
  if (cut < 0) return label;
  const rest = label.slice(cut + 2);
  // A sentence that begins with the invisible separator (U+2063, set in the locale) names what is wrong itself:
  // "Chưa nhập đơn giá cho Thép P20." needs no "Dòng 1, Đơn giá:" before it (#288).
  if (rest.startsWith('\u2063')) return rest;
  return rest
    .toLocaleLowerCase()
    .includes(label.slice(0, cut).toLocaleLowerCase())
    ? rest
    : label;
}

/** A refusal that still starts with its path in the record ("lines.items: …", "quantity: …"): no box is named so. */
const PATH = /^([a-z]\w*(?:\.\w+)*): /u;

/** The sentence without the path, and the line's number where the path had one ("Dòng 2: …"). */
function worded(
  label: string,
  row: (values: { row: number; message: string }) => string,
): string {
  const path = PATH.exec(label);
  if (!path) return once(label);
  const message = label.slice(path[0].length);
  const line = /^lines\.\w+\.(\d+)/u.exec(path[1] ?? '');
  return line ? row({ row: Number(line[1]) + 1, message }) : message;
}

/**
 * The error strip at the head of the body after a save is refused: "Chưa lưu được, N chỗ cần sửa" and each error a text
 * link that scrolls to its field and puts the cursor there. A business error (`ACCOUNTING_*`) stays in a dialog: it needs
 * words and something to do. The strip is framed on all four sides.
 */
export function DocErrorStrip({
  errors,
  className,
}: {
  readonly errors: readonly DocError[];
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const refused = useSendRefused();
  if (!errors.length) return null;
  return (
    <div
      role='alert'
      data-slot='doc-error-strip'
      className={cn(
        'mb-4 min-w-0 overflow-hidden rounded-xl border border-destructive bg-destructive/6 px-4 py-3 text-sm',
        className,
      )}
    >
      <p className='flex items-center gap-2 font-semibold text-destructive'>
        <CircleAlert aria-hidden className='size-4 shrink-0' />
        {refused
          ? t(`doc.errors.refused.${refused}`)
          : t('doc.errors.title', { count: errors.length })}
      </p>
      <ul className='mt-2 flex min-w-0 flex-wrap gap-x-4 gap-y-1'>
        {errors.map((error) => (
          <li key={error.field} className='max-w-full min-w-0'>
            <button
              type='button'
              className='block min-h-6 max-w-full rounded-sm break-words text-left text-destructive underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
              onClick={() => focusDocField(error.field, error.reveal)}
            >
              {worded(error.label, (values) => t('doc.errors.row', values))}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The same strip for a refusal of "Gửi" or "Xác nhận" that names no cell: the draft is saved, and why it stays one. */
export function RefusedStrip({
  kind,
  message,
}: {
  readonly kind: 'submit' | 'confirm' | 'approve';
  readonly message: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='alert'
      data-slot='doc-error-strip'
      className='min-w-0 rounded-xl border border-destructive bg-destructive/6 px-4 py-3 text-sm'
    >
      <p className='flex items-center gap-2 font-semibold text-destructive'>
        <CircleAlert aria-hidden className='size-4 shrink-0' />
        {t(`doc.errors.refused.${kind}`)}
      </p>
      <p className='mt-2 break-words text-destructive'>{message}</p>
    </div>
  );
}

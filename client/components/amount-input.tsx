import { useTranslation } from '@nocobase/i18n/client';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
} from 'react';

import { Input } from '#components/ui/input';
import { cn } from '#lib/utils';

import {
  groupTyped,
  isShorthand,
  marksFor,
  parseShorthand,
  parseTyped,
  showNumber,
} from '#lib/grouped-number';

/**
 * A number typed with thousands separators ("1.000.000") that also takes the way money is said aloud: "500tr" is
 * 500.000.000 and "1,5ty" is 1.500.000.000, shown grouped under the box while typing and in the box once it is left
 * (docs/design/lam-lai-5-module.md, "Điều kiện"). The value it reports is the number, or the raw text while it does not
 * read as one. The caret stays after the same digit when the separators move.
 */
export function AmountInput({
  value,
  onValue,
  onBlur,
  plain = false,
  ...rest
}: {
  /** The box alone, with no frame and no wrapper of its own: for the big figure of a form, styled by where it stands. */
  readonly plain?: boolean;
  readonly value: number | string | undefined;
  readonly onValue: (value: number | string) => void;
} & Omit<
  ComponentProps<typeof Input>,
  'value' | 'onChange' | 'type'
>): ReactElement {
  const { i18n } = useTranslation();
  const marks = marksFor(i18n.language);
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  // The draft is kept only while it still means the stored value ("12," stays "12," until a digit follows).
  const shown =
    draft !== null &&
    (isShorthand(draft) || parseTyped(draft, marks) === (value ?? ''))
      ? draft
      : showNumber(value, marks);
  useLayoutEffect(() => {
    if (caret.current !== null && ref.current) {
      ref.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  });
  const said =
    draft !== null && isShorthand(draft) && typeof value === 'number';
  const typing: ComponentProps<'input'> = {
    value: shown,
    onBlur: (event) => {
      setDraft(null);
      onBlur?.(event);
    },
    onChange: (event) => {
      const raw = event.target.value;
      if (isShorthand(raw)) {
        setDraft(raw);
        onValue(parseShorthand(raw, marks) ?? '');
        return;
      }
      const at = event.target.selectionStart ?? raw.length;
      const significant = raw.slice(0, at).replaceAll(marks.group, '').length;
      const text = groupTyped(raw, marks);
      // Put the caret after the same count of characters that are not separators.
      let seen = 0;
      let position = 0;
      while (position < text.length && seen < significant) {
        if (text[position] !== marks.group) seen += 1;
        position += 1;
      }
      caret.current = position;
      setDraft(text);
      onValue(parseTyped(text, marks));
    },
  };
  if (plain)
    return (
      <input
        {...rest}
        ref={ref}
        type='text'
        inputMode={rest.inputMode ?? 'decimal'}
        {...typing}
      />
    );
  return (
    <div className='relative min-w-0'>
      <Input
        {...rest}
        className={cn(rest.className, said && 'pr-32')}
        ref={ref}
        type='text'
        inputMode='text'
        {...typing}
      />
      {said ? (
        // Inside the box, so that leaving it changes nothing around it: a click that blurs the box still lands.
        <span className='pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground tabular-nums'>
          = {showNumber(value, marks)}
        </span>
      ) : null}
    </div>
  );
}

/** The item cell of a short form's line: a 42px picture, the name (picker or words) and one quiet line under it. */
import { useTranslation } from '@nocobase/i18n/client';
import { Box } from 'lucide-react';
import {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { ItemThumb } from '#components/item-photo';
import { useCatalogRows } from '../../pages/stock/catalog-rows.js';
import { ShortCardContext } from './card-line.js';

export function ShortItem({
  itemCode,
  children,
  sub,
  subTone,
  description,
  onDescription,
  descriptionLabel,
  title,
}: {
  /** The name whole, shown on hover when the box cuts it. */
  readonly title?: string;
  /** '' while nothing is picked: the dashed tile. */
  readonly itemCode: string;
  /** The name: a picker, or words. */
  readonly children: ReactNode;
  /** Words under the name, in place of the description box. */
  readonly sub?: ReactNode;
  readonly subTone?: 'warn' | 'danger';
  /** The line's description, typed under the name ("Thêm mô tả"). Left out, the line has none. */
  readonly description?: string;
  readonly onDescription?: (value: string) => void;
  readonly descriptionLabel?: string;
}): ReactElement {
  const { t } = useTranslation();
  // The pictures come with the item list, one request for the screen (never one a line). An item past the list's first
  // 200 keeps the box icon.
  const picture = useCatalogRows('item').byId.get(itemCode)?.imageFileId;
  // A description that only repeats the name says nothing.
  const own = description && description.trim() !== title?.trim() ? description : '';
  const said = sub !== undefined ? Boolean(sub) : Boolean(own);
  // A closed line card of a phone says one useful line, never an empty box to type in.
  const card = useContext(ShortCardContext);
  const closed = card && !card.open ? card : null;
  const line = closed ? (closed.sub?.text ?? sub ?? own) : undefined;
  // A name of two lines leaves no third one for "Thêm mô tả" (khung-man-that.md).
  const name = useRef<HTMLDivElement>(null);
  const [twoLines, setTwoLines] = useState(false);
  useLayoutEffect(() => {
    const box = name.current;
    if (!box || typeof ResizeObserver !== 'function') return;
    const measure = (): void => {
      const words = box.querySelector<HTMLElement>(
        '[data-slot="catalog-picker"] span, [data-short-item-name]',
      );
      setTwoLines(Boolean(words && words.offsetHeight > 27));
    };
    const watcher = new ResizeObserver(measure);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, [itemCode]);
  return (
    <div
      data-short-item
      data-blank={!itemCode || undefined}
      data-described={said || undefined}
      data-two-lines={(!said && twoLines) || undefined}
      // A click beside the name types the description.
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest('button,input,[role]'))
          event.currentTarget
            .querySelector<HTMLInputElement>('[data-short-description]')
            ?.focus();
      }}
      title={title || undefined}
    >
      {itemCode ? (
        <ItemThumb
          itemId={itemCode}
          fileId={typeof picture === 'string' ? picture : null}
          size={42}
          className='rounded-[10px]'
        />
      ) : (
        <span aria-hidden data-short-thumb>
          <Box />
        </span>
      )}
      <div data-short-item-text ref={name}>
        {children}
        {closed ? (
          <>
            {line ? (
              <small data-tone={closed.sub ? closed.sub.tone : subTone}>
                {line}
              </small>
            ) : null}
            {closed.descriptionSlot && onDescription && itemCode
              ? createPortal(
                  <label data-line-sheet-row>
                    {/* The row number tells the boxes apart for a screen reader; in one line's sheet it says nothing. */}
                    <span>{descriptionLabel?.replace(/ \d+$/u, '')}</span>
                    <input
                      value={own}
                      placeholder={t('shortForms.frame.addDescription')}
                      onChange={(event) => onDescription(event.target.value)}
                    />
                  </label>,
                  closed.descriptionSlot,
                )
              : null}
          </>
        ) : sub !== undefined ? (
          sub ? (
            <small data-tone={subTone}>{sub}</small>
          ) : null
        ) : onDescription && itemCode ? (
          <input
            data-short-description
            aria-label={descriptionLabel}
            value={own}
            placeholder={t('shortForms.frame.addDescription')}
            onChange={(event) => onDescription(event.target.value)}
          />
        ) : null}
      </div>
    </div>
  );
}

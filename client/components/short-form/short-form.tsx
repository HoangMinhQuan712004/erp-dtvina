import { useTranslation } from '@nocobase/i18n/client';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  useContext,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from 'cn';

import { DateEmptyText } from '#components/date-empty-text';

import { ShortScanContext } from './scan-context.js';

import { PickerNoneContext } from '#components/picker-none';
import { AboveBarContext } from './above-bar.js';
import { ViewSlotsContext } from './view-slots.js';
import './short-form.css';

/**
 * The frame of the short forms (mb-moi-*, `.agents/rules/line-details.md` "Short forms: one frame"): a grey left column
 * (who, how much, the facts, the switches) and the table with what is worked from it on the right, the buttons at the foot.
 * The widths follow the pane (styles in `short-form.css`): 372px from 1180px, 300px from 900px, stacked below, the phone
 * layout under 640px. No screen sets its own size, colour or gap: it only fills the slots.
 */
export function ShortForm({
  strip,
  left,
  children,
  bar,
  className,
  slot,
}: {
  /** Added to the frame's own classes. */
  readonly className?: string;
  /** `data-slot` of the form's body. */
  readonly slot?: string;
  /** The error strip over everything. */
  readonly strip?: ReactNode;
  readonly left: ReactNode;
  /** The right column, in this order: toolbar, notices, table, choices, plan line, totals. */
  readonly children: ReactNode;
  readonly bar?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const aboveBar = useContext(AboveBarContext);
  return (
    <div
      data-slot='document-frame'
      data-short-form
      className={cn('@container/doc', className)}
    >
      <DateEmptyText value={t('shortForms.frame.chooseDate')}>
        <div data-short-body data-slot={slot}>
          {strip ? <div data-short-strip>{strip}</div> : null}
          <div data-short-columns>
            <div data-short-left>{left}</div>
            <div data-short-right>
              {children}
              {aboveBar}
            </div>
          </div>
        </div>
      </DateEmptyText>
      {bar}
    </div>
  );
}

/** The box the line table (`DocLines short`) or another table stands in: it takes the height left and scrolls inside. */
export function ShortTable({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div data-short-table className={className}>
      {children}
    </div>
  );
}

/** The 40px row over the table: its name (or the tabs) and count at the left, the scan box and "Lấy từ…" at the right. */
export function ShortToolbar({
  title,
  count,
  tabs,
  children,
}: {
  readonly title?: ReactNode;
  readonly count?: ReactNode;
  readonly tabs?: ReactNode;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <div data-short-toolbar>
      <div data-short-heading>
        {title ? <h3 data-short-title>{title}</h3> : null}
        {count ? <span data-short-count>{count}</span> : null}
      </div>
      {tabs}
      <ShortScanContext.Provider value>
        <div data-short-actions>{children}</div>
      </ShortScanContext.Provider>
    </div>
  );
}

export type NoticeTone = 'warn' | 'danger' | 'info';
export interface ShortNotice {
  readonly key: string;
  readonly tone: NoticeTone;
  /** The bold sentence. */
  readonly title: ReactNode;
  readonly text?: ReactNode;
  /** Buttons under the sentence, inside the same box. */
  readonly actions?: ReactNode;
  /** `data-slot` of the sentence and its buttons. */
  readonly slot?: string;
}
const SEVERITY: Record<NoticeTone, number> = { danger: 2, warn: 1, info: 0 };

/** One box for every notice of the screen, coloured by the most serious one; a line per sentence. */
export function ShortNotices({
  items,
}: {
  readonly items: readonly (ShortNotice | false | null | undefined)[];
}): ReactElement | null {
  const shown = items.filter((item): item is ShortNotice => Boolean(item));
  if (!shown.length) return null;
  const tone = shown.reduce<NoticeTone>(
    (worst, item) =>
      SEVERITY[item.tone] > SEVERITY[worst] ? item.tone : worst,
    'info',
  );
  return (
    <div
      data-short-notices={tone}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      {shown.map((item) => (
        <div key={item.key} data-short-notice={item.tone} data-slot={item.slot}>
          <p>
            <b>{item.title}</b>
            {item.text ? <> {item.text}</> : null}
          </p>
          {item.actions ? (
            <div data-short-notice-actions>{item.actions}</div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export interface ShortChoice<Value extends string> {
  readonly value: Value;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
}

/**
 * Two (or three) equal cards with a dot, a bold name and one line. `stacked` puts them one over the other (the purpose of a
 * material request in the left column); a phone draws a stacked group as a segmented row.
 */
export function ShortChoices<Value extends string>({
  label,
  value,
  options,
  onChange,
  stacked = false,
  required = false,
}: {
  readonly label: string;
  readonly value: Value;
  readonly options: readonly ShortChoice<Value>[];
  readonly onChange: (value: Value) => void;
  readonly stacked?: boolean;
  readonly required?: boolean;
}): ReactElement {
  return (
    <div data-short-choices={stacked ? 'stacked' : 'row'}>
      <b data-short-choices-label>
        {label}
        {required ? <span data-short-star> *</span> : null}
      </b>
      <div role='radiogroup' aria-label={label} data-short-choice-list>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <button
              key={option.value}
              type='button'
              role='radio'
              aria-checked={on}
              disabled={option.disabled}
              data-short-choice
              onClick={() => onChange(option.value)}
            >
              <span aria-hidden data-short-dot />
              {option.icon}
              <span data-short-choice-text>
                <b>{option.label}</b>
                {option.hint ? <small>{option.hint}</small> : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "Xác nhận thì máy lập:" and what, one line. */
export function ShortPlan({
  lead,
  children,
}: {
  readonly lead?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <p data-short-plan>
      {lead ? <b>{lead}: </b> : null}
      {children}
    </p>
  );
}

export interface ShortTotal {
  readonly key: string;
  readonly label: ReactNode;
  readonly value?: ReactNode;
  /** A box before the figure ("10% cả đơn"). */
  readonly control?: ReactNode;
  readonly muted?: boolean;
  /** Stays on a phone too: a step between the goods and the last figure. */
  readonly phone?: boolean;
}

/** The 84px strip of figures, the last one big at the right. A document with no money has none. */
export function ShortTotals({
  cells,
  middle,
  after,
  total,
  slot,
}: {
  /** `data-slot` of the strip. */
  readonly slot?: string;
  readonly cells?: readonly (ShortTotal | false | null | undefined)[];
  /** What takes the free room between (the progress of a payment). */
  readonly middle?: ReactNode;
  /** Figures between the middle and the last one. */
  readonly after?: readonly (ShortTotal | false | null | undefined)[];
  readonly total: ShortTotal;
}): ReactElement {
  const { t } = useTranslation();
  // On a phone's view of a record the total stands in the bar at the foot.
  const foot = useContext(ViewSlotsContext)?.total;
  const atFoot = (line: ReactElement): ReactNode =>
    foot ? createPortal(line, foot) : line;
  const figures = (
    list: readonly (ShortTotal | false | null | undefined)[] | undefined,
  ): ReactNode =>
    list?.map((cell) =>
      cell ? (
        <div
          key={cell.key}
          data-short-total
          data-row={cell.key}
          data-phone={cell.phone || undefined}
        >
          <span data-short-total-label>{cell.label}</span>
          <span data-short-total-value data-muted={cell.muted || undefined}>
            {cell.control}
            {cell.value !== undefined ? <b>{cell.value}</b> : null}
          </span>
        </div>
      ) : null,
    );
  return (
    <PickerNoneContext value={t('shortForms.frame.noTax')}>
      <div data-short-totals data-slot={slot}>
        {figures(cells)}
        {middle ? (
          <div data-short-total data-short-middle>
            {middle}
          </div>
        ) : null}
        {figures(after)}
        {atFoot(
          <div data-short-total data-short-grand data-row={total.key}>
            <span data-short-total-label>
              {total.label}
              {typeof total.label === 'string' &&
              cells?.some((cell) => cell && cell.key === 'tax') ? (
                <span data-phone-only>{t('shortForms.frame.withTax')}</span>
              ) : null}
            </span>
            <b data-slot='foot-total'>{total.value}</b>
          </div>,
        )}
      </div>
    </PickerNoneContext>
  );
}

/** Under a phone, what the left column holds past the first facts is folded behind "Thông tin khác". */
/** A note or a yes and no says nothing on the folded row of a phone. */
const UNTOLD = /^(ghi chú|note|备注)|^(có|không|yes|no|是|否)$/iu;

/** One fact on that row: a bare date is said with its label ("Giao 30/12/2026"), anything else as it is. */
function foldedWords(value: Element): string {
  const said = (value.firstChild?.textContent ?? '').trim();
  let row = value.parentElement;
  while (row && !row.querySelector('[data-short-info-label]'))
    row = row.parentElement;
  const label = (
    row?.querySelector('[data-short-info-label]')?.textContent ?? ''
  )
    .replace(/\s*\*$/u, '')
    .trim();
  if (UNTOLD.test(said) || UNTOLD.test(label)) return '';
  if (!/^\d{2}\/\d{2}\/\d{4}/u.test(said)) return said;
  const word = label.replace(/^ngày\s+/iu, '');
  return `${word.charAt(0).toLocaleUpperCase()}${word.slice(1)} ${said}`;
}

export function ShortMore({
  summary,
  title,
}: {
  readonly summary?: ReactNode;
  /** On the view of a record under a phone, what the one folded row is called ("Thông tin đơn"). */
  readonly title?: string;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // Without its own words the row says what it holds: the labels of the rows folded behind it.
  const self = useRef<HTMLButtonElement>(null);
  const [held, setHeld] = useState('');
  const [folded, setFolded] = useState('');
  useLayoutEffect(() => {
    const labels = [
      ...(self.current
        ?.closest('[data-short-left]')
        ?.querySelectorAll('[data-secondary] [data-short-info-label]') ?? []),
    ].map((label, at) => {
      const words = (label.textContent ?? '').replace(/\s*\*$/u, '').trim();
      return at ? words.charAt(0).toLocaleLowerCase() + words.slice(1) : words;
    });
    // A view folds every fact: the row then says their values ("23/12/2026, Kho thành phẩm").
    const view = self.current?.closest('[data-short-form="view"]');
    const values = view
      ? [
          ...(self.current
            ?.closest('[data-short-facts]')
            ?.querySelectorAll('[data-view-value]') ?? []),
        ].map(foldedWords)
      : [];
    setFolded(values.filter(Boolean).join(', '));
    setHeld(labels.join(', '));
    // A row with nothing behind it is not drawn (a form whose other facts are all out, or hidden by the type).
    const left = self.current?.closest('[data-short-left]');
    // What the "more" row opens is said on the column itself, so no rule has to search for it.
    for (const box of [left, self.current?.closest('[data-short-facts]')])
      box?.toggleAttribute('data-more-open', open);
    if (self.current)
      self.current.hidden =
        summary === undefined &&
        !view &&
        !left?.querySelector(
          '[data-secondary], [data-short-party-extra], [data-short-party-rows], [data-slot="delivery-print"]',
        );
  }, [open, summary]);
  return (
    <button
      ref={self}
      type='button'
      data-short-more
      aria-expanded={open}
      className={cn(open && 'is-open')}
      onClick={() => setOpen(!open)}
    >
      {folded ? (
        <>
          <span data-short-info-label data-view-wide>
            {t('shortForms.frame.more')}
          </span>
          <span data-short-info-label data-view-narrow>
            {title ?? t('shortForms.view.info')}
          </span>
          <span data-short-more-value data-view-wide>
            {summary ?? held}
          </span>
          <span data-short-more-value data-view-narrow>
            {summary ?? folded}
          </span>
        </>
      ) : (
        <>
          <span data-short-info-label>{t('shortForms.frame.more')}</span>
          <span data-short-more-value>{summary ?? held}</span>
        </>
      )}
      <span aria-hidden data-short-chevron />
    </button>
  );
}

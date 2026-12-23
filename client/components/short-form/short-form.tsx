import { useTranslation } from '@nocobase/i18n/client';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  useContext,
} from 'react';
import { cn } from 'cn';

import { DateEmptyText } from '#components/date-empty-text';

import { ShortScanContext } from './scan-context.js';

import { AboveBarContext } from './above-bar.js';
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
      {title ? <h3 data-short-title>{title}</h3> : null}
      {count ? <span data-short-count>{count}</span> : null}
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
  const figures = (
    list: readonly (ShortTotal | false | null | undefined)[] | undefined,
  ): ReactNode =>
    list?.map((cell) =>
      cell ? (
        <div key={cell.key} data-short-total data-row={cell.key}>
          <span data-short-total-label>{cell.label}</span>
          <span data-short-total-value data-muted={cell.muted || undefined}>
            {cell.control}
            {cell.value !== undefined ? <b>{cell.value}</b> : null}
          </span>
        </div>
      ) : null,
    );
  return (
    <div data-short-totals data-slot={slot}>
      {figures(cells)}
      {middle ? (
        <div data-short-total data-short-middle>
          {middle}
        </div>
      ) : null}
      {figures(after)}
      <div data-short-total data-short-grand data-row={total.key}>
        <span data-short-total-label>{total.label}</span>
        <b data-slot='foot-total'>{total.value}</b>
      </div>
    </div>
  );
}

/** Under a phone, what the left column holds past the first facts is folded behind "Thông tin khác". */
export function ShortMore({
  summary,
}: {
  readonly summary?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // Without its own words the row says what it holds: the labels of the rows folded behind it.
  const self = useRef<HTMLButtonElement>(null);
  const [held, setHeld] = useState('');
  useLayoutEffect(() => {
    const labels = [
      ...(self.current
        ?.closest('[data-short-left]')
        ?.querySelectorAll('[data-secondary] [data-short-info-label]') ?? []),
    ].map((label, at) => {
      const words = (label.textContent ?? '').replace(/\s*\*$/u, '').trim();
      return at ? words.charAt(0).toLocaleLowerCase() + words.slice(1) : words;
    });
    setHeld(labels.join(', '));
  }, [open]);
  return (
    <button
      ref={self}
      type='button'
      data-short-more
      aria-expanded={open}
      className={cn(open && 'is-open')}
      onClick={() => setOpen(!open)}
    >
      <span data-short-info-label>{t('shortForms.frame.more')}</span>
      <span data-short-more-value>{summary ?? held}</span>
      <span aria-hidden data-short-chevron />
    </button>
  );
}

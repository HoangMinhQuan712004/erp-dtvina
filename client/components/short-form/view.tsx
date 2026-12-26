/**
 * The pieces of the view of a record in a project of short forms (`de-bai-man-xem.md`, mock `mau-that/xem-*`): the screen a
 * record opens on. `RecordPage` with `shortView` draws the head and the two columns; a page fills them with these and with the
 * blocks of the entry frame (`ShortParty`, `ShortCredit`, `ShortFacts`, `ShortTable`, `ShortTotals`).
 */
import { useContext, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { cn } from 'cn';

import './short-view.css';
import { ShortFact } from './left.js';
import { ViewSlotsContext } from './view-slots.js';

/** One read fact. With no value, faded words say why (never a dash). */
export function ViewFact({
  label,
  children,
  empty,
  aside,
  secondary,
}: {
  readonly label: ReactNode;
  readonly children?: ReactNode;
  /** The faded words of an empty value. */
  readonly empty?: ReactNode;
  /** A quiet word beside the value ("còn 14 ngày"). */
  readonly aside?: ReactNode;
  readonly secondary?: boolean;
}): ReactElement | null {
  const blank = children === undefined || children === null || children === '';
  if (blank && !empty) return null;
  return (
    <ShortFact label={label} secondary={secondary}>
      {blank ? (
        <span data-view-empty>{empty}</span>
      ) : (
        <span data-view-value>
          {children}
          {aside ? <small>{aside}</small> : null}
        </span>
      )}
    </ShortFact>
  );
}

export type ViewTone = 'done' | 'part' | 'none';

export interface ViewStep {
  readonly key: string;
  readonly icon: ReactNode;
  readonly label: ReactNode;
  /** At the right of the label: the document it made, or "Chưa thu". */
  readonly link?: {
    readonly text: ReactNode;
    readonly to?: string;
    readonly tone?: 'danger' | 'plain';
    /** What a phone says instead of a long document number ("1"), on the name's row. */
    readonly short?: ReactNode;
  };
  readonly title: ReactNode;
  readonly aside?: ReactNode;
  /** Read by resting the pointer on the figures and the bar. */
  readonly hint?: string;
  /** 0 to 100. */
  readonly percent: number;
  readonly tone: ViewTone;
}

/** A phone has no room for a document's number beside the step's name: it says how many there are. */
const shortOf = (link: NonNullable<ViewStep['link']>): ReactNode =>
  link.short ??
  (typeof link.text === 'string' && /^\p{Lu}{2,}[-/]\S*\d/u.test(link.text)
    ? 1
    : undefined);

const toneOfPercent = (percent: number): ViewTone =>
  percent >= 100 ? 'done' : percent > 0 ? 'part' : 'none';
// eslint-disable-next-line react-refresh/only-export-components -- tested beside the strip
export { toneOfPercent };

type Words = (key: string, values?: Record<string, unknown>) => string;

/** What a progress step says of lines: nothing yet, some of them, or all. "Đủ" only when whole. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the strips
export function lineWords(
  t: Words,
  input: {
    readonly done: number;
    readonly total: number;
    readonly percent: number;
    /** What to say when nothing has moved. */
    readonly nothing: 'received' | 'delivered' | 'ordered' | 'moved';
  },
): string {
  const { done, total, percent, nothing } = input;
  if (total > 0 && done >= total)
    return t('shortForms.view.wholeItems', { count: total });
  if (done > 0) return t('shortForms.view.wholeLines', { done, total });
  return percent > 0
    ? t('shortForms.view.partWay')
    : t(`shortForms.view.nothing.${nothing}`);
}

// eslint-disable-next-line react-refresh/only-export-components -- shared by the strips
export function billedWords(t: Words, percent: number): string {
  if (percent <= 0) return t('shortForms.view.nothing.billed');
  if (percent >= 100) return t('shortForms.view.billedAll');
  return t('shortForms.view.billedPercent', { percent });
}

/** The bar of a step or of a cell: green when whole, amber in part, grey with nothing. */
export function ViewBar({
  percent,
  tone = toneOfPercent(percent),
}: {
  readonly percent: number;
  readonly tone?: ViewTone;
}): ReactElement {
  return (
    <span aria-hidden data-view-bar data-tone={tone}>
      <i style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </span>
  );
}

/** The progress strip over the lines: one block per step of the chain. Its amounts may repeat the totals strip. */
export function ViewProgress({
  steps,
  label,
}: {
  readonly steps: readonly ViewStep[];
  readonly label: string;
}): ReactElement | null {
  const view = useContext(ViewSlotsContext);
  const slot = view?.steps;
  if (!steps.length || view?.quiet) return null;
  // The first step not finished is the one being worked on.
  const current = steps.find((step) => step.tone !== 'done')?.key;
  const strip = (
    <ol data-short-progress aria-label={label}>
      {steps.map((step) => (
        <li
          key={step.key}
          data-step={step.key}
          data-current={step.key === current || undefined}
          title={step.hint}
        >
          <span data-view-step-head>
            <span data-view-step-name>
              {step.icon}
              {step.label}
            </span>
            {step.link ? (
              step.link.to ? (
                <Link to={step.link.to} data-view-step-link>
                  {shortOf(step.link) === undefined ? (
                    step.link.text
                  ) : (
                    <>
                      <span data-view-wide>{step.link.text}</span>
                      <span data-view-narrow>{shortOf(step.link)}</span>
                    </>
                  )}
                </Link>
              ) : (
                <span data-view-step-link data-tone={step.link.tone}>
                  {step.link.text}
                </span>
              )
            ) : null}
          </span>
          <span data-view-step-figures>
            <b>{step.title}</b>
            {step.aside ? <small>{step.aside}</small> : null}
          </span>
          <ViewBar percent={step.percent} tone={step.tone} />
        </li>
      ))}
    </ol>
  );
  return slot ? createPortal(strip, slot) : strip;
}

/** A cell of a line: what was done, what is left, and the bar ("6.000  còn 4.000"). */
export function ViewDone({
  done,
  left,
  percent,
  className,
  word,
  hint,
}: {
  readonly hint?: string;
  /** What the figure is, said only on a phone card, which has no column heading ("đã nhận 0"). */
  readonly word?: string;
  readonly done: ReactNode;
  readonly left: ReactNode;
  readonly percent: number;
  readonly className?: string;
}): ReactElement {
  const tone = toneOfPercent(percent);
  return (
    <span
      data-view-done
      data-tone={tone}
      className={cn(className)}
      title={hint}
    >
      <span>
        <span>
          {word ? <span data-view-card-word>{word} </span> : null}
          {done}
        </span>
        <b>{left}</b>
      </span>
      <ViewBar percent={percent} tone={tone} />
    </span>
  );
}

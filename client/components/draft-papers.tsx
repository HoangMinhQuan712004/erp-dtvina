import { useTranslation } from '@nocobase/i18n/client';
import { FileClock } from 'lucide-react';
import { createContext, Fragment, useContext, type ReactElement } from 'react';
import { Link } from 'react-router';

import type { ViewStep } from '#components/short-form/view';
import { Button } from '#components/ui/button';
import {
  DRAFT_PAGES,
  draftPath,
  type DraftPapers,
} from '#hooks/use-draft-papers';

/** True where a new paper already says whose the work is: one line, not two (#309). */
// eslint-disable-next-line react-refresh/only-export-components -- read by this note alone
export const WorkHeldContext = createContext(false);

/** On a new paper: why it starts empty, or with the rest only, and the way to the draft that holds the goods (#278). */
export function DraftPapersNote({
  target,
  found,
  nothing = false,
}: {
  readonly target: string;
  readonly found: DraftPapers | undefined;
  /** A new paper found no goods to start with: said even when no draft holds them. */
  readonly nothing?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const held = useContext(WorkHeldContext);
  if (held || (!found?.papers.length && !nothing)) return null;
  const to = draftPath(target, found);
  return (
    <div
      data-slot='draft-papers'
      role='status'
      className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2 text-13'
    >
      <FileClock
        aria-hidden
        className='size-4 shrink-0 text-(--status-warning)'
      />
      <p className='min-w-0 flex-1 basis-52'>
        {found?.papers.length ? (
          <>
            {t(`draftPapers.${found.covered ? 'covered' : 'part'}`, {
              source: found.source,
            })}{' '}
            {found.papers.map((paper, index) => (
              <Fragment key={paper.id ?? index}>
                {index ? ', ' : ''}
                <b className='whitespace-nowrap'>
                  {paper.number ?? t('draftPapers.by', { name: paper.maker })}
                </b>
              </Fragment>
            ))}
            .
          </>
        ) : (
          t('draftPapers.nothing')
        )}
      </p>
      {to ? (
        <Button
          variant='outline'
          size='sm'
          className='bg-background pointer-coarse:min-h-11'
          nativeButton={false}
          render={<Link to={to} />}
        >
          {t('draftPapers.openNew')}
        </Button>
      ) : null}
    </div>
  );
}

/** On a new paper: why the closed or held order it comes from gives it nothing (#290). */
export function StoppedOrderNote({
  text,
}: {
  readonly text: string;
}): ReactElement {
  return (
    <div
      data-slot='draft-papers'
      role='alert'
      className='rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2 text-13'
    >
      {text}
    </div>
  );
}

/**
 * A progress step of a viewed paper while a draft already holds its goods: the draft's number above (opens it), "Đang có nháp"
 * where the step would say nothing was done, or beside what is done.
 */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the strips
export function draftStep(
  t: (key: string, values?: Record<string, unknown>) => string,
  step: ViewStep,
  target: string,
  found: DraftPapers | undefined,
): ViewStep {
  if (!found?.papers.length || step.percent >= 100) return step;
  const numbers = found.papers.flatMap((paper) => paper.number ?? []);
  const text = numbers.length
    ? numbers.join(', ')
    : t('draftPapers.theirs', {
        name: found.papers.map((paper) => paper.maker).join(', '),
      });
  const first = found.papers.find((paper) => paper.id);
  const to = first
    ? `${DRAFT_PAGES[target]}/${encodeURIComponent(first.id ?? '')}`
    : undefined;
  const having = (
    <span className='text-(--status-warning)'>{t('draftPapers.having')}</span>
  );
  // A phone keeps the step's name alone on its row: whose draft it is goes under the figure (the number opens it).
  const narrow = (
    <span data-view-narrow className='text-13'>
      <br />
      {to ? (
        <Link
          to={to}
          className='font-semibold text-primary pointer-coarse:-my-3 pointer-coarse:inline-block pointer-coarse:py-3'
        >
          {text}
        </Link>
      ) : (
        <span className='font-normal text-muted-foreground'>{text}</span>
      )}
    </span>
  );
  return {
    ...step,
    link: to ? { text, short: '', to } : { text, tone: 'plain' },
    title: (
      <span>
        {step.percent > 0 ? step.title : having}
        {narrow}
      </span>
    ),
    ...(step.percent > 0 ? { aside: having } : {}),
  };
}

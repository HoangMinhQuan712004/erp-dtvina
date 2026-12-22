import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CheckIcon } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactElement,
} from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { useMediaQuery } from '#components/list-detail/layout';
import { Button } from '#components/ui/button';
import { useFeatureOff } from '#lib/features';
import { cn } from 'cn';

import type { CatalogKey } from '../catalogs/config.js';
import { useCountText } from './setup-count.js';
import { SetupDetail } from './setup-detail.js';
import {
  SETUP_PATH,
  type SetupGuideData,
  type SetupStatus,
  type SetupStep,
  type SetupStepKey,
} from './use-setup.js';

// The add form and everything it needs load only once somebody adds something.
const SetupAdd = lazy(() => import('./setup-add.js'));

export type StepName = 'company' | SetupStepKey;
/** The step shown, kept in the address so that coming back from another page shows it again. */
const STEP_PARAM = 'step';

const settled = (step: SetupStep): boolean => step.done || step.skipped;
const doneCount = (steps: readonly SetupStep[]): number =>
  // The company is the first step and was done before this block exists.
  1 + steps.filter(settled).length;

interface GuideProps {
  readonly status: SetupStatus;
  readonly guide: SetupGuideData;
  readonly steps: readonly SetupStep[];
  readonly onChange: (status: SetupStatus) => void;
}

/** "Làm sau", "Tiếp tục thiết lập" and "Bỏ qua": shown at once, put back if the server refuses. */
function useGuideWrite({ status, onChange }: GuideProps) {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  return useCallback(
    (path: string, json: object, expected: SetupGuideData) => {
      onChange({ ...status, guide: expected });
      void api
        .request<{ data: SetupStatus }>({
          path: `${SETUP_PATH}/${path}`,
          method: 'POST',
          json,
        })
        .then(
          ({ data }) => onChange(data),
          () => {
            onChange(status);
            toaster.show({ type: 'error', title: t('homeSetup.guide.failed') });
          },
        );
    },
    [api, status, onChange, toaster, t],
  );
}

function Progress({
  done,
  total,
  className,
}: {
  readonly done: number;
  readonly total: number;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='progressbar'
      aria-label={t('homeSetup.guide.title')}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      className={cn('h-1.5 overflow-hidden rounded-sm bg-muted', className)}
    >
      <div
        className='h-full rounded-sm bg-primary'
        style={{ width: `${(done / total) * 100}%` }}
      />
    </div>
  );
}

/**
 * "Thiết lập ban đầu" (.agents/rules/accounting.md): the seven steps on the left, exactly one of them on the right; on a
 * phone the chosen step opens under its line.
 */
export function SetupGuide(
  props: GuideProps & {
    /** Something was added without leaving the page: read the counts again. */
    readonly onAdded: () => void;
  },
): ReactElement {
  const { status, guide, steps, onAdded } = props;
  const { t } = useTranslation();
  const write = useGuideWrite(props);
  const countText = useCountText();
  const phone = useMediaQuery('(max-width: 767px)');
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const names: readonly StepName[] = ['company', ...steps.map((s) => s.key)];
  const asked = params.get(STEP_PARAM) as StepName | null;
  const selected: StepName =
    asked && names.includes(asked)
      ? asked
      : (steps.find((step) => !settled(step))?.key ?? 'company');
  const select = useCallback(
    (name: StepName) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set(STEP_PARAM, name);
          return next;
        },
        { replace: true, state: location.state as unknown },
      );
    },
    [setParams, location.state],
  );
  // The step chosen for the person is written down too: once it is done they stay on it, here and after coming back.
  useEffect(() => {
    if (asked !== selected) select(selected);
  }, [asked, selected, select]);
  const [adding, setAdding] = useState<CatalogKey>();

  const done = doneCount(steps);
  const total = steps.length + 1;
  const year = status.fiscalYear?.start.slice(0, 4);
  const regime =
    status.chart.key === 'vn_tt99_2025'
      ? 'TT99'
      : status.chart.key === 'vn_tt133_2016'
        ? 'TT133'
        : undefined;
  // With Kế toán off nothing on the screen speaks of the books.
  const noAccounting = useFeatureOff('accounting');
  const companyNote = noAccounting
    ? ''
    : [regime, year && t('homeSetup.guide.year', { year })]
        .filter(Boolean)
        .join(', ');

  const detail = (
    <SetupDetail
      key={selected}
      status={status}
      name={selected}
      step={steps.find((step) => step.key === selected)}
      onAdd={setAdding}
      onLater={() =>
        write('guideState', { state: 'later' }, { ...guide, state: 'later' })
      }
    />
  );

  return (
    <section
      data-slot='home-setup-guide'
      aria-labelledby='home-setup-guide-title'
      className='overflow-hidden rounded-xl border border-border bg-card md:grid md:grid-cols-[16rem_minmax(0,1fr)] lg:grid-cols-[18.75rem_minmax(0,1fr)]'
    >
      <div className='px-2.5 pt-4 pb-3 md:border-r md:border-border'>
        <div className='px-2.5 pb-3'>
          <h2
            id='home-setup-guide-title'
            className='font-heading text-base font-semibold'
          >
            {t('homeSetup.guide.title')}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('homeSetup.guide.progress', { done, total })}
          </p>
          <Progress done={done} total={total} className='mt-2' />
        </div>
        <ol aria-label={t('homeSetup.guide.steps')} className='space-y-0.5'>
          {names.map((name, index) => {
            const step = steps.find((item) => item.key === name);
            const isDone = !step || step.done;
            const current = name === selected;
            const note = !step
              ? companyNote
              : step.done
                ? countText(step)
                : step.skipped
                  ? t('homeSetup.guide.skipped')
                  : '';
            return (
              <li key={name} data-step={name}>
                <button
                  type='button'
                  aria-current={current ? 'step' : undefined}
                  onClick={() => select(name)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-[44px]',
                    current ? 'bg-primary/8' : 'hover:bg-muted',
                  )}
                >
                  <span
                    role='img'
                    aria-label={
                      isDone ? t('homeSetup.guide.done') : String(index + 1)
                    }
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border-2 text-[0.6875rem] font-semibold tabular-nums',
                      isDone
                        ? 'border-(--status-success) bg-(--status-success) text-background'
                        : current
                          ? 'border-primary text-primary'
                          : 'border-input text-muted-foreground',
                    )}
                  >
                    {isDone ? (
                      <CheckIcon
                        aria-hidden
                        className='size-3'
                        strokeWidth={3}
                      />
                    ) : (
                      index + 1
                    )}
                  </span>
                  {/* On a tablet the column is narrow: what is counted goes under the name instead of squeezing it. */}
                  <span className='flex min-w-0 flex-1 items-center justify-between gap-2 md:max-lg:flex-col md:max-lg:items-start md:max-lg:gap-0'>
                    <span
                      className={cn('font-medium', current && 'text-primary')}
                    >
                      {t(`homeSetup.steps.${name}.title`)}
                    </span>
                    {note ? (
                      <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
                        {note}
                      </span>
                    ) : null}
                  </span>
                </button>
                {phone && current ? (
                  <div className='my-1.5 rounded-lg border border-border'>
                    {detail}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
      {phone ? null : detail}
      {adding ? (
        <Suspense fallback={null}>
          <SetupAdd
            target={adding}
            onClose={() => setAdding(undefined)}
            onSaved={() => {
              setAdding(undefined);
              onAdded();
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
}

/** The setup put off: one line above the everyday page. */
export function SetupStrip(props: GuideProps): ReactElement {
  const { guide, steps } = props;
  const { t } = useTranslation();
  const write = useGuideWrite(props);
  const done = doneCount(steps);
  const total = steps.length + 1;
  const left = steps
    .filter((step) => !step.done && !step.skipped)
    .map((step) => t(`homeSetup.steps.${step.key}.title`));
  return (
    <section
      data-slot='home-setup-strip'
      aria-label={t('homeSetup.guide.title')}
      className='flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-4 py-3'
    >
      <Progress done={done} total={total} className='w-30 shrink-0' />
      <p className='min-w-48 flex-1 text-sm'>
        <b className='font-semibold'>
          {t('homeSetup.guide.strip', { done, total })}
        </b>
        {left.length ? (
          <span className='ml-3 text-muted-foreground'>
            {t('homeSetup.guide.stripLeft', { steps: left.join(', ') })}
          </span>
        ) : null}
      </p>
      <Button
        variant='outline'
        size='sm'
        className='pointer-coarse:h-11'
        onClick={() =>
          write('guideState', { state: 'open' }, { ...guide, state: 'open' })
        }
      >
        {t('homeSetup.guide.resume')}
      </Button>
    </section>
  );
}

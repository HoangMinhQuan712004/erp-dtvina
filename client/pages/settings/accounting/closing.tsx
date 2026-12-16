import { companyToday } from '#lib/company-day';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarDays, ChevronRight, History, LockKeyhole } from 'lucide-react';
import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import {
  ReadOnlyValue,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
} from '#components/settings-form';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath } from '#hooks/use-list-data';
import { cn } from 'cn';

import { useCatalogLinks } from '../../catalogs/links.js';
import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { useRoleNames, useTitle } from '../permissions/data.js';
import { DateField, RoleField } from './form.js';
import { FormFrame } from './form-frame.js';
import {
  closingChange,
  monthState,
  monthsOf,
  partsOf,
  quickDates,
  wholeMonths,
  type ClosingChange,
  type MonthCell,
  type MonthState,
} from './closing-model.js';
import { asText, useAccountingForm } from './use-form.js';

interface AuditRow {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly changes: {
    readonly fields?: Record<string, { from?: unknown; to?: unknown }>;
  } | null;
}
interface FiscalYear {
  readonly name: string;
  readonly yearStartDate: string;
  readonly yearEndDate: string;
}

const WATCHED = ['accountsFrozenTillDate', 'roleAllowedForFrozenEntries'];

/** The look of a month in each state. The two "will" states are striped and dashed: they are drafts, not facts. */
const MONTH_CLASS: Record<MonthState, string> = {
  open: 'border-border text-muted-foreground',
  locked:
    'border-transparent bg-tone-violet-surface text-tone-violet-foreground',
  partial: 'border-tone-violet-foreground/45 text-tone-violet-foreground',
  willLock:
    'border-[1.5px] border-dashed border-tone-violet-foreground text-tone-violet-foreground',
  willReopen:
    'border-[1.5px] border-dashed border-tone-amber-foreground text-tone-amber-foreground',
};
const STRIPES: Partial<Record<MonthState, string>> = {
  willLock:
    'repeating-linear-gradient(135deg, var(--tone-violet-surface) 0 6px, var(--card) 6px 10px)',
  willReopen:
    'repeating-linear-gradient(135deg, var(--tone-amber-surface) 0 6px, var(--card) 6px 10px)',
  partial:
    'linear-gradient(90deg, var(--tone-violet-surface) 50%, transparent 50%)',
};

/**
 * System settings → Kế toán → Khoá sổ (docs/design/accounting-ui.md, "Tab Khoá sổ"): where the books are closed to, as a
 * sentence and as the twelve months of the fiscal year that holds today; each month is a button that fills in its last
 * day. The date field, the three quick buttons and the months only edit the draft, and the strip previews it (months that
 * will close are violet stripes, months that will reopen amber). The save bar says the days it closes or opens; opening a
 * period asks first, with "Giữ khoá" focused. Only the two fields are kept here; the check when a voucher is posted is
 * B8's (`PostingGuards.validateFrozenDate`).
 */
export default function AccountingClosingPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const links = useCatalogLinks('accounting');
  const form = useAccountingForm(
    'accounting/company',
    (draft) => {
      const json: Record<string, unknown> = {};
      for (const name of WATCHED)
        if (name in draft) json[name] = draft[name] === '' ? null : draft[name];
      return json;
    },
    {
      tab: t('accounting.closing.tab'),
      groupOf: () => t('accounting.closing.change.title'),
      consequence: () => saveSentence(),
    },
  );
  const { current, canUpdate, value, set, error } = form;
  const [asking, setAsking] = useState(false);
  const answerRef = useRef<((go: boolean) => void) | undefined>(undefined);

  // The day format of the app (day/month/year in the viewer's language) and today, read once per visit.
  const dayFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    [language],
  );
  const today = useMemo(() => companyToday(), []);
  /** A `yyyy-mm-dd` day as the app writes days, or "Chưa đặt". */
  const showDate = (raw: unknown): string => {
    const text = asText(raw);
    const parts = partsOf(text);
    return parts
      ? dayFormat.format(new Date(parts.year, parts.month - 1, parts.day))
      : t('accounting.closing.none');
  };

  const roles = useRoleNames().data?.data;
  const roleTitle = useTitle();
  const showRole = (raw: unknown): string => {
    const key = asText(raw);
    if (!key) return t('accounting.closing.none');
    const found = roles?.find((role) => role.key === key);
    return found ? roleTitle(found.title, found.key) : key;
  };

  const saved = asText(current?.accountsFrozenTillDate);
  const draft = asText(value('accountsFrozenTillDate'));
  const savedRole = asText(current?.roleAllowedForFrozenEntries);
  const draftRole = asText(value('roleAllowedForFrozenEntries'));
  const change = closingChange(saved, draft);
  const reopening = change.kind === 'reopen' || change.kind === 'clear';

  /** "11/2026", "11 đến 12/2026" or "11/2026 đến 02/2027": the months a range covers, when it covers whole ones. */
  const monthsText = (from: string, to: string): string | undefined => {
    const months = wholeMonths(from, to);
    if (!months) return undefined;
    const { first, last } = months;
    const two = (n: number) => String(n).padStart(2, '0');
    if (first.year === last.year && first.month === last.month)
      return `${two(first.month)}/${first.year}`;
    const to_ = t('accounting.closing.bar.to');
    return first.year === last.year
      ? `${two(first.month)} ${to_} ${two(last.month)}/${last.year}`
      : `${two(first.month)}/${first.year} ${to_} ${two(last.month)}/${last.year}`;
  };

  const exceptText = draftRole
    ? t('accounting.closing.bar.except', { role: showRole(draftRole) })
    : '';
  /** The save bar's sentence for the date, in days. */
  const dateSentence = (move: ClosingChange): string => {
    switch (move.kind) {
      case 'lock':
        return t('accounting.closing.bar.lock', {
          from: showDate(move.from),
          to: showDate(move.to),
          except: exceptText,
        });
      case 'first':
        return t('accounting.closing.bar.first', {
          to: showDate(move.to),
          except: exceptText,
        });
      case 'reopen':
        return t('accounting.closing.bar.reopen', {
          from: showDate(move.from),
          to: showDate(move.to),
        });
      case 'clear':
        return t('accounting.closing.bar.clear', { to: showDate(move.to) });
      default:
        return '';
    }
  };
  const dateTitle = (move: ClosingChange): string | undefined => {
    switch (move.kind) {
      case 'lock': {
        const months = monthsText(move.from, move.to);
        return months
          ? t('accounting.closing.bar.monthsTitleLock', { months })
          : t('accounting.closing.bar.rangeTitleLock', {
              from: showDate(move.from),
              to: showDate(move.to),
            });
      }
      case 'first':
        return t('accounting.closing.bar.titleFirst', {
          to: showDate(move.to),
        });
      case 'reopen': {
        const months = monthsText(move.from, move.to);
        return months
          ? t('accounting.closing.bar.monthsTitleReopen', { months })
          : t('accounting.closing.bar.rangeTitleReopen', {
              from: showDate(move.from),
              to: showDate(move.to),
            });
      }
      case 'clear':
        return t('accounting.closing.bar.titleClear');
      default:
        return undefined;
    }
  };
  const roleChanged =
    savedRole !== draftRole && 'roleAllowedForFrozenEntries' in form.draft;
  function saveSentence(): string {
    const parts = [
      dateSentence(change),
      roleChanged
        ? t('accounting.closing.bar.role', { role: showRole(draftRole) })
        : '',
    ].filter(Boolean);
    return parts.join(' ');
  }
  const barTitle = dateTitle(change);
  const barText = saveSentence();

  // Reopening asks first, in the words of the days it opens; "Giữ khoá" has the focus and Esc keeps the draft.
  const confirm = (): Promise<boolean> => {
    if (!reopening) return Promise.resolve(true);
    return new Promise((resolve) => {
      answerRef.current = (go) => {
        answerRef.current = undefined;
        setAsking(false);
        resolve(go);
      };
      setAsking(true);
    });
  };
  const reopenedMonths =
    change.kind === 'reopen' ? monthsText(change.from, change.to) : undefined;

  // The fiscal year that holds today, for the strip of months.
  const fiscal = useSettingsData<{ data: { items: FiscalYear[] } }>(
    buildListPath('documents/fiscalYear/records', {
      filter: JSON.stringify([
        { field: 'yearStartDate', op: 'lte', value: today },
        { field: 'yearEndDate', op: 'gte', value: today },
      ]),
      limit: 1,
    }),
  );
  const year = fiscal.data?.data.items[0];
  const cells = useMemo(
    () => (year ? monthsOf(year.yearStartDate, year.yearEndDate) : []),
    [year],
  );
  const quick = quickDates(today);

  const canReadAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  const audit = useSettingsData<{ data: AuditRow[] }>(
    'audit/events?pageSize=30&actions=accounting.companyUpdate',
    { active: canReadAudit },
  );
  const recent = (audit.data?.data ?? [])
    .filter((row) => WATCHED.some((name) => row.changes?.fields?.[name]))
    .slice(0, 3);
  const timeFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    [language],
  );
  const when = (iso: string): string => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : `${dayFormat.format(date)} ${t('accounting.closing.recent.at')} ${timeFormat.format(date)}`;
  };

  const fiscalPath = links.listPath('fiscalYear');

  return (
    <SettingsModulePage
      layout='form'
      ownPage
      title={t('accounting.closing.tab')}
      description={t('ownPages.closing')}
    >
      <FormFrame
        form={form}
        confirm={confirm}
        {...(barTitle ? { barTitle } : {})}
        {...(barText ? { barText } : {})}
      >
        {current ? (
          <SettingsLayout>
            <section
              data-slot='closing-status'
              className='overflow-hidden rounded-xl border bg-card text-card-foreground'
            >
              <div className='flex flex-col gap-4 p-4 @[640px]/settings:px-5'>
                <div className='flex items-start gap-3'>
                  <IconTile icon={LockKeyhole} tone='violet' size={32} />
                  <div className='flex min-w-0 flex-col gap-1'>
                    <h2 className='text-20 leading-snug font-semibold tracking-tight'>
                      {saved ? (
                        <>
                          {t('accounting.closing.status.locked')}{' '}
                          <span className='text-tone-violet-foreground tabular-nums'>
                            {showDate(saved)}
                          </span>
                        </>
                      ) : (
                        t('accounting.closing.status.unlocked')
                      )}
                    </h2>
                    <p className='text-[0.8125rem] leading-snug text-muted-foreground'>
                      {saved
                        ? savedRole
                          ? t('accounting.closing.status.lockedText', {
                              date: showDate(saved),
                              role: showRole(savedRole),
                            })
                          : t('accounting.closing.status.lockedNoRole', {
                              date: showDate(saved),
                            })
                        : t('accounting.closing.status.unlockedText')}
                    </p>
                  </div>
                </div>
                {fiscal.error ? null : !fiscal.data ? (
                  <Skeleton className='h-14 w-full' />
                ) : year ? (
                  <MonthStrip
                    year={year}
                    cells={cells}
                    saved={saved}
                    draft={draft}
                    today={today}
                    editable={canUpdate}
                    dayFormat={dayFormat}
                    onPick={(day) => set('accountsFrozenTillDate', day)}
                  />
                ) : (
                  <p
                    data-slot='closing-no-year'
                    className='flex flex-wrap items-baseline gap-x-3 text-[0.8125rem] text-muted-foreground'
                  >
                    {t('accounting.closing.year.none', {
                      year: today.slice(0, 4),
                    })}
                    {fiscalPath ? (
                      <Link
                        to={fiscalPath}
                        className='text-primary underline-offset-4 hover:underline'
                      >
                        {t('accounting.closing.year.open')}
                      </Link>
                    ) : null}
                  </p>
                )}
              </div>
            </section>

            <SettingsGroup
              id='closing'
              tone='violet'
              icon={CalendarDays}
              title={t('accounting.closing.change.title')}
              description={t('accounting.closing.change.description')}
            >
              <SettingRow
                id='accountsFrozenTillDate'
                controlId='company-frozenTill'
                label={t('accounting.closing.change.dateLabel')}
                hint={t('accounting.closing.change.dateHint')}
                changed={form.changed('accountsFrozenTillDate')}
                previous={showDate(form.previous('accountsFrozenTillDate'))}
                error={error('accountsFrozenTillDate')}
                control={
                  canUpdate ? (
                    <div className='flex flex-col gap-2'>
                      <DateField
                        id='company-frozenTill'
                        label={t('accounting.closing.change.dateLabel')}
                        value={draft}
                        onChange={(next) => set('accountsFrozenTillDate', next)}
                      />
                      {quick ? (
                        <div
                          role='group'
                          aria-label={t('accounting.closing.quick.group')}
                          className='flex flex-wrap gap-1.5'
                        >
                          {(
                            [
                              [
                                'lastMonth',
                                t('accounting.closing.quick.lastMonth'),
                                quick.lastMonth,
                              ],
                              [
                                'lastQuarter',
                                t('accounting.closing.quick.lastQuarter'),
                                quick.lastQuarter,
                              ],
                              [
                                'lastYear',
                                t('accounting.closing.quick.lastYear', {
                                  year: quick.lastYearNumber,
                                }),
                                quick.lastYear,
                              ],
                            ] as const
                          ).map(([key, label, day]) => {
                            const chosen = draft === day;
                            return (
                              <Button
                                key={key}
                                type='button'
                                variant='outline'
                                size='sm'
                                data-quick={key}
                                disabled={chosen}
                                title={showDate(day)}
                                className='pointer-coarse:h-11'
                                onClick={() =>
                                  set('accountsFrozenTillDate', day)
                                }
                              >
                                {label}
                                {chosen ? (
                                  <span className='ml-1 text-xs font-normal text-muted-foreground'>
                                    {t('accounting.closing.quick.current')}
                                  </span>
                                ) : null}
                              </Button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <ReadOnlyValue empty={t('accounting.closing.none')}>
                      {saved ? showDate(saved) : undefined}
                    </ReadOnlyValue>
                  )
                }
              />
              {/* A reader sees the date only (docs/design/accounting-ui.md, "Trạng thái"). */}
              {canUpdate ? (
                <SettingRow
                  id='roleAllowedForFrozenEntries'
                  controlId='company-frozenRole'
                  label={t('accounting.closing.change.roleLabel')}
                  hint={t('accounting.closing.change.roleHint')}
                  changed={form.changed('roleAllowedForFrozenEntries')}
                  previous={showRole(
                    form.previous('roleAllowedForFrozenEntries'),
                  )}
                  error={error('roleAllowedForFrozenEntries')}
                  control={
                    <RoleField
                      id='company-frozenRole'
                      label={t('accounting.closing.change.roleLabel')}
                      value={draftRole}
                      onChange={(next) =>
                        set('roleAllowedForFrozenEntries', next)
                      }
                    />
                  }
                />
              ) : null}
            </SettingsGroup>

            {canReadAudit ? (
              <SettingsGroup
                id='closing-recent'
                tone='slate'
                icon={History}
                title={t('accounting.closing.recent.title')}
                description={t('accounting.closing.recent.description')}
                headerEnd={
                  <Link
                    to='/settings/audit/events?module=accounting'
                    className='text-sm text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                  >
                    {t('accounting.closing.recent.openLog')}
                  </Link>
                }
              >
                {recent.length === 0 ? (
                  <p className='border-t px-4 py-3 text-sm text-muted-foreground @[640px]/settings:px-5'>
                    {audit.data
                      ? t('accounting.closing.recent.none')
                      : t('accounting.closing.recent.loading')}
                  </p>
                ) : (
                  <ul data-slot='closing-log' className='flex flex-col'>
                    {recent.map((row) => {
                      const date = row.changes?.fields?.accountsFrozenTillDate;
                      const role =
                        row.changes?.fields?.roleAllowedForFrozenEntries;
                      const actor =
                        row.actorName ?? t('accounting.closing.recent.system');
                      return (
                        <li
                          key={row.id}
                          className='grid grid-cols-[2rem_minmax(0,1fr)] gap-3 border-t px-4 py-3 text-sm @[640px]/settings:px-5'
                        >
                          <PersonAvatar
                            id={row.actorId ?? 'system'}
                            name={actor}
                            size={32}
                            decorative
                          />
                          <div className='flex min-w-0 flex-col gap-1.5'>
                            {date ? (
                              <LogLine
                                actor={actor}
                                verb={t(
                                  asText(date.from) === ''
                                    ? 'accounting.closing.recent.setDate'
                                    : asText(date.to) === ''
                                      ? 'accounting.closing.recent.clearDate'
                                      : 'accounting.closing.recent.changeDate',
                                )}
                                from={showDate(date.from)}
                                to={showDate(date.to)}
                              />
                            ) : null}
                            {role ? (
                              <LogLine
                                actor={actor}
                                verb={t('accounting.closing.recent.changeRole')}
                                from={showRole(role.from)}
                                to={showRole(role.to)}
                              />
                            ) : null}
                            <span className='text-[0.8125rem] text-muted-foreground tabular-nums'>
                              {when(row.occurredAt)}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SettingsGroup>
            ) : null}
          </SettingsLayout>
        ) : null}
      </FormFrame>

      <AlertDialog
        open={asking}
        onOpenChange={(open) => {
          if (!open) answerRef.current?.(false);
        }}
      >
        <AlertDialogContent data-slot='reopen-dialog'>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {reopenedMonths
                ? t('accounting.closing.reopen.titleMonths', {
                    months: reopenedMonths,
                  })
                : t('accounting.closing.reopen.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {change.kind === 'reopen'
                ? t('accounting.closing.reopen.body', {
                    saved: showDate(saved),
                    draft: showDate(draft),
                    from: showDate(change.from),
                    to: showDate(change.to),
                  })
                : t('accounting.closing.reopen.bodyClear', {
                    saved: showDate(saved),
                    to: showDate(saved),
                  })}{' '}
              {t('accounting.closing.reopen.again', { saved: showDate(saved) })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {/* "Giữ khoá" has the focus: Enter never opens a closed period by accident. */}
            <AlertDialogCancel autoFocus>
              {t('accounting.closing.reopen.keep')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              onClick={() => answerRef.current?.(true)}
            >
              {reopenedMonths
                ? t('accounting.closing.reopen.confirmMonths', {
                    months: reopenedMonths,
                  })
                : t('accounting.closing.reopen.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsModulePage>
  );
}

/** One change of the log: who did what, and the old value struck through, an arrow, the new one. */
function LogLine({
  actor,
  verb,
  from,
  to,
}: {
  readonly actor: string;
  readonly verb: string;
  readonly from: string;
  readonly to: string;
}): ReactElement {
  return (
    <div className='flex min-w-0 flex-col gap-0.5'>
      <span>
        <b className='font-semibold'>{actor}</b> {verb}
      </span>
      <span className='flex flex-wrap items-center gap-1.5 tabular-nums'>
        <s className='text-muted-foreground'>{from}</s>
        <ChevronRight aria-hidden className='size-3.5 text-muted-foreground' />
        <span>{to}</span>
      </span>
    </div>
  );
}

/**
 * The months of the fiscal year as a group of buttons: a month filled violet is closed, today's month has the primary
 * outline, and a draft shows as stripes (violet to be closed, amber to be reopened). ← → move between months, Enter or
 * Space picks one. Under 640px of the frame the twelve cells make two rows of six, never a sideways scroll.
 */
function MonthStrip({
  year,
  cells,
  saved,
  draft,
  today,
  editable,
  dayFormat,
  onPick,
}: {
  readonly year: FiscalYear;
  readonly cells: readonly MonthCell[];
  readonly saved: string;
  readonly draft: string;
  readonly today: string;
  readonly editable: boolean;
  readonly dayFormat: Intl.DateTimeFormat;
  readonly onPick: (day: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const states = cells.map((cell) => monthState(cell, saved, draft));
  // The month that takes Tab: today's, else the last closed one, else the first.
  const todayAt = cells.findIndex(
    (cell) => cell.start <= today && today <= cell.end,
  );
  const rest = Math.max(
    todayAt,
    states.lastIndexOf('locked') >= 0 ? states.lastIndexOf('locked') : 0,
  );
  const [focused, setFocused] = useState<number>();
  const at = focused ?? rest;
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (event: KeyboardEvent, index: number) => {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const to = event.key === 'Home' ? 0 : cells.length - 1;
      setFocused(to);
      buttonsRef.current[to]?.focus();
      return;
    }
    if (!step) return;
    event.preventDefault();
    const to = Math.min(Math.max(index + step, 0), cells.length - 1);
    setFocused(to);
    buttonsRef.current[to]?.focus();
  };
  const has = (state: MonthState) => states.includes(state);
  const dayText = (value: string) => {
    const parts = partsOf(value);
    return parts
      ? dayFormat.format(new Date(parts.year, parts.month - 1, parts.day))
      : value;
  };
  const stateLabel: Record<MonthState, string> = {
    open: t('accounting.closing.month.stateOpen'),
    locked: t('accounting.closing.month.stateLocked'),
    willLock: t('accounting.closing.month.stateWillLock'),
    willReopen: t('accounting.closing.month.stateWillReopen'),
    partial: t('accounting.closing.month.statePartial'),
  };
  return (
    <div data-slot='month-strip' className='flex flex-col gap-2'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-4'>
        <span className='text-sm font-medium'>
          {t('accounting.closing.year.title', { name: year.name })}
        </span>
        <span className='text-[0.8125rem] text-muted-foreground tabular-nums'>
          {t('accounting.closing.year.range', {
            from: dayText(year.yearStartDate),
            to: dayText(year.yearEndDate),
          })}
        </span>
      </div>
      <div
        role='group'
        aria-label={t('accounting.closing.month.group')}
        className='grid grid-cols-6 gap-1 @[640px]/settings:grid-cols-[repeat(var(--months),minmax(0,1fr))]'
        style={{ ['--months' as string]: cells.length }}
      >
        {cells.map((cell, index) => {
          const state = states[index];
          const isToday = cell.start <= today && today <= cell.end;
          const name = t('accounting.closing.month.short', {
            month: cell.month,
          });
          const label = `${t('accounting.closing.month.lockTo', { month: cell.month, year: cell.year })}, ${stateLabel[state]}${isToday ? `, ${t('accounting.closing.month.current')}` : ''}`;
          const common = cn(
            'relative grid h-10 place-items-center rounded-[7px] border text-xs font-semibold tabular-nums pointer-coarse:h-11',
            MONTH_CLASS[state],
            isToday && 'border-[1.5px] border-primary text-foreground',
          );
          const style = STRIPES[state]
            ? { backgroundImage: STRIPES[state] }
            : undefined;
          return editable ? (
            <button
              key={`${cell.year}-${cell.month}`}
              ref={(element) => {
                buttonsRef.current[index] = element;
              }}
              type='button'
              data-month={`${cell.year}-${String(cell.month).padStart(2, '0')}`}
              data-state={state}
              aria-label={label}
              tabIndex={index === at ? 0 : -1}
              style={style}
              className={cn(
                common,
                'cursor-pointer outline-none hover:brightness-[0.97] focus-visible:ring-2 focus-visible:ring-ring',
              )}
              onFocus={() => setFocused(index)}
              onKeyDown={(event) => move(event, index)}
              onClick={() => onPick(cell.end)}
            >
              {name}
            </button>
          ) : (
            <span
              key={`${cell.year}-${cell.month}`}
              role='img'
              data-month={`${cell.year}-${String(cell.month).padStart(2, '0')}`}
              data-state={state}
              aria-label={label}
              style={style}
              className={common}
            >
              {name}
            </span>
          );
        })}
      </div>
      <ul
        data-slot='month-legend'
        className='flex flex-wrap gap-x-3.5 gap-y-1 text-12 text-muted-foreground'
      >
        <Key swatch='bg-tone-violet-surface'>
          {t('accounting.closing.legend.locked')}
        </Key>
        <Key swatch='border-[1.5px] border-primary'>
          {t('accounting.closing.legend.current')}
        </Key>
        <Key swatch='border border-border'>
          {t('accounting.closing.legend.open')}
        </Key>
        {has('partial') ? (
          <Key swatch='border border-tone-violet-foreground/45'>
            {t('accounting.closing.legend.partial')}
          </Key>
        ) : null}
        {has('willLock') ? (
          <Key
            swatch='border-[1.5px] border-dashed border-tone-violet-foreground'
            tone='text-tone-violet-foreground'
          >
            {t('accounting.closing.legend.willLock')}
          </Key>
        ) : null}
        {has('willReopen') ? (
          <Key
            swatch='border-[1.5px] border-dashed border-tone-amber-foreground'
            tone='text-tone-amber-foreground'
          >
            {t('accounting.closing.legend.willReopen')}
          </Key>
        ) : null}
      </ul>
    </div>
  );
}

function Key({
  swatch,
  tone,
  children,
}: {
  readonly swatch: string;
  readonly tone?: string;
  readonly children: string;
}): ReactElement {
  return (
    <li className={cn('flex items-center gap-1.5', tone)}>
      <i
        aria-hidden
        className={cn('inline-block size-3 rounded-[3px]', swatch)}
      />
      {children}
    </li>
  );
}

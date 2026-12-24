import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2, Calculator } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { SaveBar } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import {
  ReadOnlyValue,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
  SettingsSkeleton,
} from '#components/settings-form';
import { Button } from '#components/ui/button';
import { TouchSwitch } from '#components/touch-switch';

import { refusalData } from '#lib/refusal-metadata';
import { formatAmount } from '../../catalogs/form-model.js';
import { SettingsError } from '../../settings/shared.js';
import { useListData } from '#hooks/use-list-data';

/** One account or cost centre the screen lists, as `GET /manufacturing/fixedOverheads` gives it in `view`. */
interface Option {
  readonly id: string;
  readonly number?: string;
  readonly name: string;
  readonly fixed: boolean;
  readonly amount: number | null;
}

interface View {
  readonly framework: 'tt99' | 'tt133';
  /** False for a person outside the price group: the amounts and the figures line are left out. */
  readonly priced: boolean;
  readonly accounts: readonly Option[];
  readonly costCenters: readonly Option[];
  readonly latest: {
    readonly periodFrom: string;
    readonly periodTo: string;
    readonly approved: boolean;
    readonly unabsorbed: number;
  } | null;
}

interface Answer {
  readonly accounts: readonly string[];
  readonly costCenters: readonly string[];
  readonly view: View;
}

const PATH = 'manufacturing/fixedOverheads';

/**
 * "Chi phí chung cố định" (mock chi-phi-co-dinh, docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md): which accounts of the overhead family
 * and which cost centres are fixed, so the period costing leaves out of the cost the share that the work did not absorb. One switch a row,
 * the amount the latest period costed came to before it; the bar saves the marks as they stand. Amounts are in the price group, so a
 * person without it sees the marks alone.
 */
export default function FixedOverheadsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.fixedOverheads.${key}`, options);
  const answer = useListData<{ data: Answer }>(PATH);
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'manufacturing.fixedOverheads' },
    action: 'update',
  });
  const view = answer.data?.data.view;
  const saved = answer.data?.data;
  // What a person changed since the answer arrived; a new answer (after saving) starts over from its marks.
  const [edit, setEdit] = useState<{
    readonly base: Answer;
    readonly accounts: ReadonlySet<string>;
    readonly costCenters: ReadonlySet<string>;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const mine = edit && edit.base === saved ? edit : null;
  const accounts: ReadonlySet<string> =
    mine?.accounts ?? new Set(saved?.accounts ?? []);
  const centres: ReadonlySet<string> =
    mine?.costCenters ?? new Set(saved?.costCenters ?? []);
  const setAccounts = (next: ReadonlySet<string>): void => {
    if (saved) setEdit({ base: saved, accounts: next, costCenters: centres });
  };
  const setCentres = (next: ReadonlySet<string>): void => {
    if (saved) setEdit({ base: saved, accounts, costCenters: next });
  };
  const was = useMemo(
    () => ({
      accounts: new Set(saved?.accounts ?? []),
      centres: new Set(saved?.costCenters ?? []),
    }),
    [saved],
  );
  const differs = (now: ReadonlySet<string>, before: ReadonlySet<string>) =>
    [...now].filter((id) => !before.has(id)).length +
    [...before].filter((id) => !now.has(id)).length;
  const changes =
    differs(accounts, was.accounts) + differs(centres, was.centres);
  const mayEdit = canUpdate.can === true;
  const toggle = (
    set: ReadonlySet<string>,
    put: (next: ReadonlySet<string>) => void,
    id: string,
    on: boolean,
  ): void => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    put(next);
  };
  const discard = (): void => setEdit(null);
  const save = async (): Promise<void> => {
    if (!changes || saving || !mayEdit) return;
    setSaving(true);
    try {
      await api.request({
        path: PATH,
        method: 'PUT',
        json: { accounts: [...accounts], costCenters: [...centres] },
      });
      answer.reload();
    } catch (error) {
      const found = error as { reason?: string } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, { ...refusalData(error),
          defaultValue: text('failed'),
        }),
      });
    } finally {
      setSaving(false);
    }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
      if (event.key === 'Escape' && changes && !saving) discard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (answer.error)
    return <SettingsError error={answer.error} retry={answer.reload} />;
  if (!view) return <SettingsSkeleton />;

  const money = (value: number | null): string =>
    value === null ? '' : formatAmount(String(value), i18n.language);
  const priced = view.priced;
  const month = (day: string): string =>
    `${day.slice(5, 7)}/${day.slice(0, 4)}`;
  const marked = (all: readonly Option[], set: ReadonlySet<string>): number =>
    all.filter((one) => set.has(one.id)).length;

  const row = (
    kind: 'account' | 'centre',
    one: Option,
    set: ReadonlySet<string>,
    put: (next: ReadonlySet<string>) => void,
    before: ReadonlySet<string>,
  ): ReactElement => {
    const on = set.has(one.id);
    const controlId = `fixed-${kind}-${one.id}`;
    return (
      <SettingRow
        key={one.id}
        id={controlId}
        controlId={controlId}
        label={
          <>
            <b>{one.number ?? one.name}</b>
            {one.number ? ` ${one.name}` : ''}
          </>
        }
        hint={kind === 'centre' && on ? text('centreAll') : undefined}
        changed={on !== before.has(one.id)}
        control={
          <div className='flex min-w-0 items-center justify-end gap-3'>
            {one.amount !== null ? (
              <span
                data-slot='fixed-amount'
                className='min-w-0 truncate text-sm text-muted-foreground tabular-nums'
              >
                {money(one.amount)}
              </span>
            ) : null}
            {mayEdit ? (
              <TouchSwitch
                id={controlId}
                checked={on}
                ariaLabel={`${one.number ?? ''} ${one.name}`.trim()}
                onCheckedChange={(next) => toggle(set, put, one.id, next)}
                label={
                  <span className='min-w-14 text-left text-sm text-muted-foreground'>
                    {on ? text('fixed') : text('variable')}
                  </span>
                }
              />
            ) : (
              <ReadOnlyValue>
                {on ? text('fixed') : text('variable')}
              </ReadOnlyValue>
            )}
          </div>
        }
      />
    );
  };

  return (
    <div
      data-slot='fixed-overheads'
      className='@container/settings mx-auto flex w-full max-w-[70rem] min-w-0 flex-col gap-4 p-4'
    >
      <div className='flex flex-col gap-1.5'>
        <h1 className='text-xl font-semibold'>{text('title')}</h1>
        <p className='max-w-[46rem] text-sm text-muted-foreground'>
          {text('intro')}
        </p>
        {priced ? (
          <p data-slot='fixed-latest' className='text-sm'>
            {view.latest
              ? text('latest', {
                  month: month(view.latest.periodTo),
                  amount: money(view.latest.unabsorbed),
                  where: view.latest.approved
                    ? text('booked')
                    : text('notBooked'),
                })
              : text('never')}
          </p>
        ) : null}
        {!mayEdit ? (
          <p className='text-sm text-muted-foreground'>{text('readOnly')}</p>
        ) : null}
      </div>
      <SettingsLayout>
        <SettingsGroup
          id='fixed-accounts'
          tone='blue'
          icon={Calculator}
          title={
            view.framework === 'tt99'
              ? text('accounts.tt99')
              : text('accounts.tt133')
          }
          description={text('marked', {
            count: marked(view.accounts, accounts),
            total: view.accounts.length,
          })}
        >
          {view.accounts.map((one) =>
            row('account', one, accounts, setAccounts, was.accounts),
          )}
        </SettingsGroup>
        <SettingsGroup
          id='fixed-centres'
          tone='green'
          icon={Building2}
          title={text('centres.title')}
          description={text('marked', {
            count: marked(view.costCenters, centres),
            total: view.costCenters.length,
          })}
        >
          {view.costCenters.map((one) =>
            row('centre', one, centres, setCentres, was.centres),
          )}
        </SettingsGroup>
      </SettingsLayout>
      {changes ? (
        <SaveBar
          title={text('changed', { count: changes })}
          end={
            <>
              <Button variant='ghost' onClick={discard} disabled={saving}>
                {text('discard')}
              </Button>
              <PendingButton
                busy={saving}
                identity='fixed-overheads-save'
                onClick={() => void save()}
              >
                {text('save')}
              </PendingButton>
            </>
          }
        />
      ) : null}
    </div>
  );
}

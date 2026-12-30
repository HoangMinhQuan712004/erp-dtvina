import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Star } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { FormField } from '#components/overlay';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

const STANDINGS = ['trading', 'prospect', 'stopped'] as const;
const GRADES = [1, 2, 3, 4, 5] as const;

interface Profile {
  readonly shortName: string | null;
  readonly grade: number | null;
  readonly standing: (typeof STANDINGS)[number] | null;
}

/** "Thông tin khách": short name, grade in stars and standing, which the core's customer has no box for. */
export function ProfileTab({
  customerId,
}: {
  readonly customerId: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const path = `dtv/customers/${encodeURIComponent(customerId)}`;
  const read = useListData<{ data: Profile & { readonly canEdit: boolean } }>(
    path,
    { keepPreviousData: true, scopes: [path] },
  );
  const saved = read.data?.data;
  const [edits, setEdits] = useState<Partial<Profile>>({});
  const [busy, setBusy] = useState(false);
  if (!saved)
    return read.error ? (
      <p className='py-6 text-sm text-muted-foreground'>
        {t('dtvCustomer.loadFailed')}
      </p>
    ) : (
      <Skeleton className='h-40 w-full' />
    );
  const value: Profile = {
    shortName: saved.shortName,
    grade: saved.grade,
    standing: saved.standing,
    ...edits,
  };
  const locked = !saved.canEdit || busy;
  const set = (next: Partial<Profile>): void =>
    setEdits((held) => ({ ...held, ...next }));

  async function save(): Promise<void> {
    setBusy(true);
    try {
      await api.request({ path, method: 'PUT', json: value });
      announceDataChange({ scopes: [path, 'dtv/activities'] });
      setEdits({});
      toaster.show({ type: 'success', title: t('dtvCustomer.saved') });
    } catch {
      toaster.show({ type: 'error', title: t('dtvCustomer.saveFailed') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-slot='dtv-customer-profile' className='grid max-w-xl gap-5 py-2'>
      <FormField id='dtv-short-name' label={t('dtvCustomer.shortName')}>
        <Input
          id='dtv-short-name'
          maxLength={100}
          disabled={locked}
          value={value.shortName ?? ''}
          placeholder={t('dtvCustomer.shortNameHint')}
          onChange={(event) => set({ shortName: event.target.value || null })}
        />
      </FormField>
      <div className='grid gap-1.5'>
        <span className='text-13 font-medium'>{t('dtvCustomer.grade')}</span>
        <fieldset
          aria-label={t('dtvCustomer.grade')}
          className='flex flex-wrap items-center'
        >
          {GRADES.map((grade) => (
            <button
              key={grade}
              type='button'
              disabled={locked}
              aria-pressed={value.grade === grade}
              aria-label={t('dtvCustomer.gradeOf', { grade })}
              // The grade it already has takes it away.
              onClick={() =>
                set({ grade: value.grade === grade ? null : grade })
              }
              className='grid size-9 place-items-center rounded-lg outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none pointer-coarse:size-11'
            >
              <Star
                aria-hidden
                className={cn(
                  'size-5',
                  value.grade !== null && grade <= value.grade
                    ? 'fill-current text-(--status-warning)'
                    : 'text-muted-foreground',
                )}
              />
            </button>
          ))}
          <span className='ml-2 text-sm text-muted-foreground'>
            {value.grade === null
              ? t('dtvCustomer.noGrade')
              : t('dtvCustomer.gradeOf', { grade: value.grade })}
          </span>
        </fieldset>
      </div>
      <div className='grid justify-items-start gap-1.5'>
        <span className='text-13 font-medium'>{t('dtvCustomer.standing')}</span>
        <SegmentedButtons<string>
          ariaLabel={t('dtvCustomer.standing')}
          value={value.standing ?? ''}
          disabled={locked}
          options={STANDINGS.map((one) => ({
            value: one,
            label: t(`dtvCustomer.standings.${one}`),
          }))}
          onChange={(next) =>
            set({ standing: STANDINGS.find((one) => one === next) ?? null })
          }
        />
      </div>
      {saved.canEdit && Object.keys(edits).length ? (
        <div className='flex gap-2'>
          <Button
            type='button'
            className='pointer-coarse:min-h-11'
            disabled={busy}
            onClick={() => void save()}
          >
            {t('dtvCustomer.save')}
          </Button>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={busy}
            onClick={() => setEdits({})}
          >
            {t('dtvCustomer.discard')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import {
  DatabaseIcon,
  DownloadIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { useAuditLabels } from './labels.js';
import { CATEGORY_TONE } from './labels.js';
import type { AuditCategory, AuditRetentionRow } from './model.js';

/** The icon of each group, beside its name in the tone the trail gives its actions. */
const CATEGORY_ICON: Record<AuditCategory, typeof DatabaseIcon> = {
  data: DatabaseIcon,
  export: DownloadIcon,
  security: ShieldCheckIcon,
  admin: SlidersHorizontalIcon,
};

type Draft = Record<AuditCategory, { kind: 'forever' | 'days'; days: string }>;

const toDraft = (rows: readonly AuditRetentionRow[]): Draft =>
  Object.fromEntries(
    rows.map((row) => [
      row.category,
      row.days == null
        ? { kind: 'forever', days: '' }
        : { kind: 'days', days: String(row.days) },
    ]),
  ) as Draft;

const daysOf = (entry: Draft[AuditCategory]): number | null | undefined => {
  if (entry.kind === 'forever') return null;
  const days = Number(entry.days);
  return Number.isInteger(days) && days >= 1 && days <= 36500
    ? days
    : undefined;
};

/**
 * How long each audit group is kept (docs/design/audit.md, "Lưu giữ"). Saving sends absolute values, so a repeated save
 * changes nothing and records nothing a second time; the server records each change in the audit trail itself.
 */
export default function AuditRetentionPage(): ReactElement {
  const labels = useAuditLabels();
  const { t } = labels;
  const api = useApiClient();
  const toaster = useToaster();
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'audit.retention' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: readonly AuditRetentionRow[] }>(
    'audit/retention',
  );
  // The draft belongs to the response it was edited from; a fresh response, such as after saving, starts it again.
  const [edited, setEdited] = useState<{ source: unknown; draft: Draft }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const draft =
    edited && edited.source === request.data
      ? edited.draft
      : request.data
        ? toDraft(request.data.data)
        : undefined;
  const setDraft = (next: Draft) =>
    setEdited({ source: request.data, draft: next });

  const rows = request.data?.data ?? [];
  const invalid = draft
    ? rows.some((row) => daysOf(draft[row.category]) === undefined)
    : false;
  const changedCount = draft
    ? rows.filter((row) => daysOf(draft[row.category]) !== row.days).length
    : 0;
  const dirty = changedCount > 0;

  const save = async () => {
    if (!draft || invalid) return;
    setSaving(true);
    setError(undefined);
    try {
      await api.request({
        path: 'audit/retention',
        method: 'PUT',
        json: Object.fromEntries(
          rows.map((row) => [row.category, daysOf(draft[row.category])]),
        ),
      });
      toaster.show({ type: 'success', title: t('audit.retention.saved') });
      request.reload();
    } catch (next) {
      setError(next);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsModulePage
      title={t('audit.title')}
      description={t('audit.retention.description')}
    >
      <Alert>
        <AlertDescription className='text-pretty'>
          {t('audit.retention.legalNote')}
        </AlertDescription>
      </Alert>
      <SettingsError error={request.error ?? error} retry={request.reload} />
      {!request.data && !request.error ? (
        <Loading />
      ) : draft ? (
        // One markup for every width (application change, owner review 2026-11-21): below 48rem of content width each
        // group is a card, its choice full-width under its name; from 48rem the same items line up as three columns
        // under a header row. A <table> squeezed the group column to a word per line and cut the last column on phones.
        <div className='@container/retention'>
          <div
            aria-hidden
            className='hidden rounded-lg bg-muted px-4 py-2.5 text-sm font-medium text-muted-foreground @3xl/retention:grid @3xl/retention:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_11rem] @3xl/retention:gap-4'
          >
            <span>{t('audit.retention.group')}</span>
            <span>{t('audit.retention.keep')}</span>
            <span>{t('audit.retention.updatedAt')}</span>
          </div>
          <ul
            aria-label={t('audit.retentionTab')}
            className='flex flex-col gap-3 @3xl/retention:gap-0'
          >
            {rows.map((row) => {
              const entry = draft[row.category];
              const name = t(`audit.categories.${row.category}`);
              const options = [
                { value: 'forever', label: t('audit.retention.forever') },
                { value: 'days', label: t('audit.retention.limited') },
              ];
              return (
                <li
                  key={row.category}
                  className='grid gap-3 rounded-xl border bg-card p-4 @3xl/retention:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_11rem] @3xl/retention:items-center @3xl/retention:gap-4 @3xl/retention:rounded-none @3xl/retention:border-0 @3xl/retention:border-b @3xl/retention:bg-transparent @3xl/retention:px-4 @3xl/retention:py-3'
                >
                  {/* The group on its tone's tile, and what it records under its name. */}
                  <div className='flex min-w-0 items-start gap-3'>
                    <IconTile
                      icon={CATEGORY_ICON[row.category]}
                      tone={CATEGORY_TONE[row.category]}
                      size={32}
                    />
                    <div className='flex min-w-0 flex-col gap-0.5'>
                      <span className='font-medium'>{name}</span>
                      <span className='text-sm text-muted-foreground'>
                        {t(`audit.retention.hints.${row.category}`)}
                      </span>
                    </div>
                  </div>
                  <div className='min-w-0'>
                    {canUpdate ? (
                      <div className='grid gap-2 sm:grid-cols-2 @3xl/retention:grid-cols-1 @5xl/retention:grid-cols-2'>
                        <Select
                          items={options}
                          value={entry.kind}
                          onValueChange={(kind) =>
                            setDraft({
                              ...draft,
                              [row.category]: {
                                ...entry,
                                kind: kind === 'days' ? 'days' : 'forever',
                              },
                            })
                          }
                        >
                          <SelectTrigger
                            aria-label={t('audit.retention.keepFor', { name })}
                            className='w-full'
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {options.map((option) => (
                              <SelectItem
                                key={option.value}
                                value={option.value}
                              >
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {entry.kind === 'days' && (
                          <span className='flex items-center gap-2'>
                            <Input
                              type='number'
                              min={1}
                              max={36500}
                              inputMode='numeric'
                              className='w-full min-w-0'
                              value={entry.days}
                              aria-label={t('audit.retention.daysFor', {
                                name,
                              })}
                              aria-invalid={
                                daysOf(entry) === undefined || undefined
                              }
                              onChange={(event) =>
                                setDraft({
                                  ...draft,
                                  [row.category]: {
                                    ...entry,
                                    days: event.target.value,
                                  },
                                })
                              }
                            />
                            <span className='shrink-0 text-sm text-muted-foreground'>
                              {t('audit.retention.days')}
                            </span>
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className='font-medium'>
                        {row.days == null
                          ? t('audit.retention.forever')
                          : t('audit.retention.daysValue', { count: row.days })}
                      </span>
                    )}
                  </div>
                  <div className='text-xs text-muted-foreground empty:hidden @3xl/retention:block @3xl/retention:text-sm'>
                    {row.updatedAt ? (
                      <>
                        <span className='@3xl/retention:sr-only'>
                          {t('audit.retention.updatedAt')}:{' '}
                        </span>
                        {labels.time(row.updatedAt)}
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {canUpdate && draft ? (
        // The save bar: after the list, and held at the bottom of the screen while there are changes, so a thumb
        // reaches it on a phone. It always says why Save is or is not available.
        <div
          className={cn(
            '-mx-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t bg-background px-4 py-3 sm:mx-0 sm:rounded-lg sm:border',
            dirty && 'sticky bottom-0 z-10',
          )}
        >
          <p
            role={invalid ? 'alert' : undefined}
            aria-live={invalid ? undefined : 'polite'}
            className={cn(
              'mr-auto min-w-0 flex-1 basis-48 text-sm',
              invalid ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {invalid
              ? t('audit.retention.invalid')
              : dirty
                ? t('audit.retention.changed', { count: changedCount })
                : t('audit.retention.unchanged')}
          </p>
          <PendingButton
            busy={saving}
            disabled={!dirty || invalid}
            onClick={() => void save()}
          >
            {t('audit.retention.save')}
          </PendingButton>
        </div>
      ) : null}
    </SettingsModulePage>
  );
}

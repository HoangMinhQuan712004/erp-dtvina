import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Lock, Workflow, X } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import {
  CellStack,
  DataTable,
  DataTableColumnHeader,
} from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';
import { Switch } from '#components/ui/switch';
import { cn } from 'cn';

import {
  CHANNELS,
  openStats,
  type ChannelKey,
  type Kind,
  type KindFigure,
  type Text,
} from './notification-model.js';

export interface MatrixGroup {
  readonly key: string;
  readonly label: string;
  readonly kinds: readonly Kind[];
}
export interface MatrixChange {
  readonly kind: string;
  readonly channel: ChannelKey;
  readonly enabled: boolean;
}

interface Row {
  readonly kind: Kind;
  readonly name: string;
  readonly trigger: string;
  readonly figure: KindFigure | undefined;
}

/**
 * "Thông báo theo từng loại" (ca-nhan-v4/ghi-chu.md): the 25 kinds by three channels, kept out of the page and opened from
 * "Chỉnh từng loại". Tabs by group; the person edits a draft and saves it once, which turns the way of receiving into
 * Tuỳ chỉnh. A required channel shows a lock ("Luôn nhận"); a channel the company does not send shows "—". The last
 * column says how many were sent in 30 days and how many opened, with "Ít mở" on the noisy ones.
 */
export function NotificationMatrix({
  open,
  ...rest
}: MatrixProps & { readonly open: boolean }): ReactElement | null {
  // Mounted only while open, so every opening starts from the saved state with the chosen group's tab.
  return open ? <MatrixSheet {...rest} /> : null;
}

interface MatrixProps {
  readonly onClose: () => void;
  readonly groups: readonly MatrixGroup[];
  readonly figures: readonly KindFigure[] | null;
  readonly startGroup: string | undefined;
  readonly text: (value: Text) => string;
  readonly busy: boolean;
  readonly onSave: (changes: MatrixChange[]) => Promise<void>;
}

function MatrixSheet({
  onClose,
  groups,
  figures,
  startGroup,
  text,
  busy,
  onSave,
}: MatrixProps): ReactElement {
  const { t } = useTranslation();
  const [tab, setTab] = useState(startGroup ?? groups[0]?.key);
  const [draft, setDraft] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );

  const group = groups.find((item) => item.key === tab) ?? groups[0];
  const slot = (kind: string, channel: ChannelKey) => `${kind}|${channel}`;
  const valueOf = (kind: Kind, channel: ChannelKey): boolean =>
    draft.get(slot(kind.id, channel)) ??
    kind.channels[channel]?.enabled ??
    false;
  const changes: MatrixChange[] = [...draft.entries()].flatMap(
    ([key, enabled]) => {
      const [kindId, channel] = key.split('|') as [string, ChannelKey];
      const kind = groups
        .flatMap((item) => item.kinds)
        .find((item) => item.id === kindId);
      return kind && kind.channels[channel]?.enabled !== enabled
        ? [{ kind: kindId, channel, enabled }]
        : [];
    },
  );

  const rows = useMemo<Row[]>(
    () =>
      (group?.kinds ?? []).map((kind) => ({
        kind,
        name: text(kind.name),
        trigger: text(kind.trigger),
        figure: figures?.find((item) => item.kind === kind.id),
      })),
    [group, figures, text],
  );

  const columns: ColumnDef<Row>[] = [
    {
      id: 'kind',
      accessorFn: (row) => row.name,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('personal.notifications.columns.kind')}
        />
      ),
      meta: {
        label: t('personal.notifications.columns.kind'),
        wrap: true,
        minWidth: 220,
      },
      enableHiding: false,
      cell: ({ row }) => (
        <CellStack
          wrap='full'
          primary={<span className='font-semibold'>{row.original.name}</span>}
          secondary={row.original.trigger}
        />
      ),
    },
    ...CHANNELS.map((channel): ColumnDef<Row> => ({
      id: channel,
      enableSorting: false,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t(`personal.notifications.channel.${channel}`)}
        />
      ),
      meta: {
        label: t(`personal.notifications.channel.${channel}`),
        minWidth: 120,
      },
      cell: ({ row }) => {
        const state = row.original.kind.channels[channel];
        if (!state)
          return (
            <span
              aria-label={t('personal.me.notify.notSent')}
              className='text-muted-foreground'
            >
              {t('personal.me.notify.dash')}
            </span>
          );
        if (state.required)
          return (
            <span
              role='img'
              aria-label={`${row.original.name}: ${t(`personal.notifications.channel.${channel}`)}, ${t('personal.me.notify.always')}`}
              className='text-13 text-muted-foreground inline-flex items-center gap-1'
            >
              <Lock className='size-3.5' aria-hidden />
              {t('personal.me.notify.always')}
            </span>
          );
        return (
          <Switch
            aria-label={`${row.original.name}: ${t(`personal.notifications.channel.${channel}`)}`}
            checked={valueOf(row.original.kind, channel)}
            disabled={busy}
            onCheckedChange={(checked) =>
              setDraft((now) =>
                new Map(now).set(slot(row.original.kind.id, channel), checked),
              )
            }
          />
        );
      },
    })),
    {
      id: 'opened',
      accessorFn: (row) => openStats(row.figure).sent,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('personal.me.notify.thirtyDays')}
        />
      ),
      meta: { label: t('personal.me.notify.thirtyDays'), minWidth: 190 },
      cell: ({ row }) => {
        const stats = openStats(row.original.figure);
        if (!row.original.figure || stats.sent === 0)
          return (
            <span className='text-muted-foreground'>
              {t('personal.me.notify.dash')}
            </span>
          );
        return (
          <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            <span>{t('personal.me.notify.sent', { count: stats.sent })}</span>
            {stats.rate !== null ? (
              <span className='text-muted-foreground'>
                {t('personal.me.notify.openedRate', {
                  percent: Math.round(stats.rate * 100),
                })}
              </span>
            ) : null}
            {stats.low ? (
              <ToneChip tone='amber'>
                {t('personal.me.notify.lowOpen')}
              </ToneChip>
            ) : null}
          </span>
        );
      },
    },
  ];

  return (
    <Sheet open onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent
        showCloseButton={false}
        className='gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-4xl'
      >
        <header className='flex items-start gap-3 px-6 pt-4 pb-3'>
          <IconTile icon={Workflow} tone='orange' size={40} />
          <div className='min-w-0 flex-1'>
            <SheetTitle className='text-18 font-semibold'>
              {t('personal.me.notify.matrixTitle')}
            </SheetTitle>
            <p className='text-13 text-muted-foreground'>
              {t('personal.me.notify.matrixLead')}
            </p>
          </div>
          <Button
            variant='outline'
            size='icon'
            aria-label={t('actions.close')}
            className='pointer-coarse:size-11'
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </header>
        <div
          role='tablist'
          aria-label={t('personal.me.notify.matrixTitle')}
          className='flex gap-5 overflow-x-auto border-b px-6'
        >
          {groups.map((item) => (
            <button
              key={item.key}
              type='button'
              role='tab'
              aria-selected={item.key === group?.key}
              onClick={() => setTab(item.key)}
              className={cn(
                'text-14 -mb-px flex min-h-8 pointer-coarse:min-h-11 shrink-0 items-center gap-1.5 border-b-2 border-transparent font-medium whitespace-nowrap',
                item.key === group?.key
                  ? 'border-primary text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
              <span className='text-12 text-muted-foreground'>
                {item.kinds.length}
              </span>
            </button>
          ))}
        </div>
        <div className='min-h-0 flex-1 overflow-y-auto px-6 py-4'>
          <DataTable<Row>
            tableId='me.notifications.matrix'
            columns={columns}
            data={rows}
            getRowId={(row) => row.kind.id}
            pagination={false}
            renderCard={(row) => (
              <div className='bg-card flex flex-col gap-2 rounded-lg border px-3 py-2'>
                <CellStack
                  wrap='full'
                  primary={
                    <span className='font-semibold'>{row.original.name}</span>
                  }
                  secondary={row.original.trigger}
                />
                <div className='flex flex-wrap gap-x-4 gap-y-1'>
                  {CHANNELS.map((channel) => {
                    const state = row.original.kind.channels[channel];
                    if (!state) return null;
                    const label = t(
                      `personal.notifications.channel.${channel}`,
                    );
                    return (
                      <label
                        key={channel}
                        className='text-13 flex items-center gap-2 pointer-coarse:min-h-11'
                      >
                        {state.required ? (
                          <Lock className='size-4' aria-hidden />
                        ) : (
                          <Switch
                            aria-label={`${row.original.name}: ${label}`}
                            checked={valueOf(row.original.kind, channel)}
                            disabled={busy}
                            onCheckedChange={(checked) =>
                              setDraft((now) =>
                                new Map(now).set(
                                  slot(row.original.kind.id, channel),
                                  checked,
                                ),
                              )
                            }
                          />
                        )}
                        {label}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          />
        </div>
        <footer className='bg-muted/30 flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]'>
          <p className='text-13 text-muted-foreground'>
            {t('personal.me.notify.matrixNote')}
          </p>
          <span className='flex gap-2'>
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={onClose}
            >
              {t('personal.me.common.cancel')}
            </Button>
            <Button
              disabled={busy || changes.length === 0}
              className='pointer-coarse:min-h-11'
              onClick={() => void onSave(changes)}
            >
              {t('personal.me.common.save')}
            </Button>
          </span>
        </footer>
      </SheetContent>
    </Sheet>
  );
}

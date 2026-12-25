import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { X } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';

import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { Loading } from '#components/loading';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';

import { deviceName } from '../device-text.js';
import { useFigure } from '../use-figure.js';

interface SignInEntry {
  readonly at: string;
  readonly ip: string | null;
  readonly browser: string | null;
  readonly os: string | null;
  readonly current: boolean;
}

/** "Lịch sử đăng nhập 30 ngày" (M3): the successful sign-ins of the person's own account. */
export function HistorySheet({
  onClose,
}: {
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const figure = useFigure<{ signIns: readonly SignInEntry[] }>('me/signIns');
  const at = useCallback(
    (iso: string) =>
      new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(iso)),
    [i18n.language],
  );
  const columns = useMemo<ColumnDef<SignInEntry>[]>(
    () => [
      {
        id: 'at',
        accessorFn: (row) => row.at,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.devices.columns.at')}
          />
        ),
        meta: { label: t('personal.me.devices.columns.at'), minWidth: 150 },
        enableHiding: false,
        cell: ({ row }) => at(row.original.at),
      },
      {
        id: 'device',
        accessorFn: (row) => `${row.browser ?? ''} ${row.os ?? ''}`,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.devices.columns.device')}
          />
        ),
        meta: {
          label: t('personal.me.devices.columns.device'),
          wrap: true,
          minWidth: 180,
        },
        cell: ({ row }) => (
          <span className='flex flex-wrap items-center gap-2'>
            {deviceName(row.original, t('personal.me.devices.unknown'), t)}
            {row.original.current ? (
              <ToneChip tone='blue'>
                {t('personal.me.devices.thisDevice')}
              </ToneChip>
            ) : null}
          </span>
        ),
      },
      {
        id: 'ip',
        accessorFn: (row) => row.ip ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.security.columns.ip')}
          />
        ),
        meta: { label: t('personal.security.columns.ip'), minWidth: 130 },
        cell: ({ row }) => row.original.ip ?? t('personal.security.unknownIp'),
      },
    ],
    [t, at],
  );
  return (
    <Sheet open onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent
        showCloseButton={false}
        className='gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl'
      >
        <header className='flex items-center gap-3 px-6 pt-4 pb-3'>
          <SheetTitle className='text-18 min-w-0 flex-1 font-semibold'>
            {t('personal.me.devices.history')}
          </SheetTitle>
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
        <div className='min-h-0 flex-1 overflow-y-auto px-6 pb-6'>
          {figure.data === undefined ? (
            <Loading />
          ) : figure.data === null ? (
            <p className='text-14 text-muted-foreground'>
              {t('personal.me.devices.historyFailed')}
            </p>
          ) : (
            <DataTable<SignInEntry>
              tableId='me.devices.signIns'
              columns={columns}
              data={figure.data.signIns}
              getRowId={(entry, index) => `${entry.at}-${index}`}
              pagination={false}
              emptyMessage={t('personal.me.devices.historyEmpty')}
              renderCard={(row) => (
                <div className='bg-card flex flex-col gap-0.5 rounded-lg border px-3 py-2'>
                  <span className='text-14 font-semibold'>
                    {deviceName(
                      row.original,
                      t('personal.me.devices.unknown'),
                      t,
                    )}
                  </span>
                  <span className='text-13 text-muted-foreground'>
                    {at(row.original.at)}
                    {row.original.ip ? `, ${row.original.ip}` : ''}
                  </span>
                </div>
              )}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

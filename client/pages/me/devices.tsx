import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ChevronRight,
  Laptop,
  LogOut,
  Monitor,
  Smartphone,
  X,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';

import {
  CellStack,
  DataTable,
  DataTableColumnHeader,
} from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RowActions } from '#components/row-actions';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';

import { agoText } from '../settings/technical/format.js';
import type { MyDevice } from './auth-util.js';
import { deviceName } from './device-text.js';
import {
  CalmLine,
  ScopeChip,
  SectionTitle,
  Suggestion,
  TitleWithScope,
} from './parts.js';
import { ChangePasswordDialog } from './password-dialog.js';
import { useFigure } from './use-figure.js';

/**
 * Personal settings › Thiết bị đăng nhập (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md). The question is "who is in my
 * account, is there a device I do not know". Sessions are grouped by browser, system and address block (M15); a device
 * seen for the first time becomes the page's one suggestion, "Đây là bạn?", and "Không phải tôi" signs it out and opens
 * the new-password dialog. The place column shows the address block: the application has no address-to-province table
 * and sends no address to another service (ghi-chu.md, M15). "Đăng xuất các máy khác" lists what it will sign out and
 * says "3 máy, 36 phiên", because a device may hold many sessions. The old per-session list, "Máy này" and signing out
 * one device are all kept here.
 */

interface SignInList {
  readonly signIns: readonly SignInEntry[];
  readonly failed: { readonly count: number; readonly lastAt: string | null };
}
interface SignInEntry {
  readonly at: string;
  readonly ip: string | null;
  readonly browser: string | null;
  readonly os: string | null;
  readonly current: boolean;
}

export default function DevicesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const devices = useFigure<MyDevice[]>('me/devices');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [signOutOnly, setSignOutOnly] = useState<MyDevice>();
  const [resetAfter, setResetAfter] = useState(true);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [history, setHistory] = useState(false);

  const name = useCallback(
    (device: Pick<MyDevice, 'browser' | 'os'>) =>
      deviceName(device, t('personal.me.devices.unknown'), t),
    [t],
  );
  const list = useMemo(() => devices.data ?? [], [devices.data]);
  const others = list.filter((device) => !device.current);
  const otherSessions = others.reduce(
    (sum, device) => sum + device.sessions,
    0,
  );
  const fresh = list.find((device) => device.isNew);
  const reload = devices.reload;

  const run = useCallback(
    async (work: () => Promise<void>, done: string): Promise<boolean> => {
      setBusy(true);
      try {
        await work();
        toaster.show({ type: 'success', title: done });
        reload();
        return true;
      } catch {
        toaster.show({ type: 'error', title: t('personal.security.failed') });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toaster, t, reload],
  );

  const answer = (device: MyDevice, reply: 'mine' | 'notMine'): void => {
    void run(
      async () => {
        await api.request({
          path: 'me/devices/answer',
          method: 'POST',
          json: { deviceKey: device.key, answer: reply },
        });
        if (reply === 'notMine') setPasswordOpen(true);
      },
      t(
        reply === 'mine'
          ? 'personal.me.devices.kept'
          : 'personal.me.devices.signedOutDevice',
      ),
    );
  };

  const columns = useMemo<ColumnDef<MyDevice>[]>(
    () => [
      {
        id: 'device',
        accessorFn: (row) => name(row),
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.devices.columns.device')}
          />
        ),
        meta: {
          label: t('personal.me.devices.columns.device'),
          wrap: true,
          minWidth: 220,
        },
        enableHiding: false,
        cell: ({ row }) => {
          const device = row.original;
          return (
            <span className='flex items-start gap-3'>
              <IconTile
                icon={iconOf(device)}
                tone={device.isNew ? 'amber' : 'slate'}
                size={32}
              />
              <CellStack
                wrap='full'
                primary={
                  <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                    <span className='font-semibold'>{name(device)}</span>
                    {device.current ? (
                      <ToneChip tone='blue'>
                        {t('personal.me.devices.thisDevice')}
                      </ToneChip>
                    ) : null}
                    {device.isNew ? (
                      <ToneChip tone='amber'>
                        {t('personal.me.devices.new')}
                      </ToneChip>
                    ) : null}
                  </span>
                }
                secondary={
                  device.sessions > 1
                    ? t('personal.me.devices.merged', {
                        count: device.sessions,
                      })
                    : undefined
                }
              />
            </span>
          );
        },
      },
      {
        id: 'place',
        accessorFn: (row) => row.place ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.devices.columns.place')}
          />
        ),
        meta: { label: t('personal.me.devices.columns.place'), minWidth: 170 },
        cell: ({ row }) => (
          <CellStack
            primary={
              row.original.place ?? t('personal.me.devices.unknownPlace')
            }
            secondary={
              row.original.ip
                ? t('personal.me.devices.ip', { ip: row.original.ip })
                : undefined
            }
          />
        ),
      },
      {
        id: 'activity',
        accessorFn: (row) => row.lastActiveAt,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('personal.me.devices.columns.activity')}
          />
        ),
        meta: {
          label: t('personal.me.devices.columns.activity'),
          minWidth: 140,
        },
        cell: ({ row }) =>
          row.original.current ? (
            <span className='text-tone-green-foreground font-semibold'>
              {t('personal.security.activeNowLabel')}
            </span>
          ) : (
            agoText(row.original.lastActiveAt, i18n.language)
          ),
      },
      {
        id: 'actions',
        header: '',
        enableHiding: false,
        enableSorting: false,
        meta: { label: '' },
        cell: ({ row }) =>
          row.original.current ? null : (
            <RowActions
              label={t('personal.me.devices.rowActions', {
                name: name(row.original),
              })}
              exposed={['signOut']}
              exposedVariant='outline'
              actions={[
                {
                  key: 'signOut',
                  label:
                    row.original.sessions > 1
                      ? t('personal.me.devices.signOutAll', {
                          count: row.original.sessions,
                        })
                      : t('personal.security.signOut'),
                  disabled: busy,
                  onClick: () => setSignOutOnly(row.original),
                },
              ]}
            />
          ),
      },
    ],
    [t, i18n.language, name, busy],
  );

  if (devices.data === undefined) return <Loading />;

  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.me.devices.title')}
            scope={
              <ScopeChip
                rule={t('personal.me.devices.scopeRule')}
                admin={{
                  path: '/settings/authentication',
                  label: t('personal.me.check.scopeAdmin'),
                }}
              />
            }
          />
        }
        description={t('personal.me.devices.lead')}
        actions={
          others.length ? (
            <Button
              variant='outline'
              disabled={busy}
              className='pointer-coarse:min-h-11'
              onClick={() => setConfirming(true)}
            >
              <LogOut aria-hidden />
              {t('personal.me.devices.signOutOthers')}
            </Button>
          ) : undefined
        }
      />
      {fresh ? (
        <Suggestion
          id={`device.${fresh.key}`}
          tone='alert'
          headline={t('personal.me.devices.askHeadline', {
            device: name(fresh),
            place: fresh.place ?? t('personal.me.devices.unknownPlace'),
          })}
          effect={t('personal.me.devices.askEffect')}
          primary={{
            label: t('personal.me.devices.itsMe'),
            busy,
            onClick: () => answer(fresh, 'mine'),
          }}
          secondary={{
            label: t('personal.me.devices.notMe'),
            destructive: true,
            busy,
            onClick: () => answer(fresh, 'notMine'),
          }}
        />
      ) : (
        <CalmLine>{t('personal.me.devices.calm')}</CalmLine>
      )}
      <section className='flex flex-col gap-2'>
        <SectionTitle
          aside={
            <Button
              variant='link'
              size='sm'
              className='text-primary text-12 pointer-coarse:min-h-11'
              onClick={() => setHistory(true)}
            >
              {t('personal.me.devices.history')}
              <ChevronRight aria-hidden />
            </Button>
          }
        >
          {t('personal.me.devices.count', { count: list.length })}
        </SectionTitle>
        <DataTable<MyDevice>
          tableId='me.devices'
          columns={columns}
          data={list}
          getRowId={(device) => device.key}
          pagination={false}
          rowData={(device) => ({
            state: device.isNew ? 'new' : device.current ? 'current' : 'known',
          })}
          renderCard={(row, card) => (
            <div
              data-testid='device-card'
              className='bg-card flex items-start gap-3 rounded-lg border px-3 py-3'
            >
              <IconTile
                icon={iconOf(row.original)}
                tone={row.original.isNew ? 'amber' : 'slate'}
                size={32}
              />
              <div className='flex min-w-0 flex-1 flex-col gap-1'>
                <span className='text-14 flex flex-wrap items-center gap-2 font-semibold'>
                  {name(row.original)}
                  {row.original.current ? (
                    <ToneChip tone='blue'>
                      {t('personal.me.devices.thisDevice')}
                    </ToneChip>
                  ) : null}
                  {row.original.isNew ? (
                    <ToneChip tone='amber'>
                      {t('personal.me.devices.new')}
                    </ToneChip>
                  ) : null}
                </span>
                <span className='text-12 text-muted-foreground'>
                  {row.original.place ?? t('personal.me.devices.unknownPlace')}
                  {row.original.ip
                    ? `, ${t('personal.me.devices.ip', { ip: row.original.ip })}`
                    : ''}
                </span>
                <span className='text-12 text-muted-foreground'>
                  {row.original.current
                    ? t('personal.security.activeNowLabel')
                    : agoText(row.original.lastActiveAt, i18n.language)}
                  {row.original.sessions > 1
                    ? `, ${t('personal.me.devices.merged', { count: row.original.sessions })}`
                    : ''}
                </span>
              </div>
              {card.actions}
            </div>
          )}
        />
      </section>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('personal.me.devices.confirmTitle', { count: others.length })}
        lead={<TileLead icon={LogOut} tone='rose' />}
        description={t('personal.me.devices.confirmText', {
          devices: others.length,
          sessions: otherSessions,
        })}
        confirmLabel={t('personal.me.devices.confirmDo', {
          count: others.length,
        })}
        pendingLabel={t('personal.push.removing')}
        busy={busy}
        onConfirm={() =>
          void run(async () => {
            await api.request({
              path: 'me/sessions/revokeOthers',
              method: 'POST',
            });
            setConfirming(false);
            if (resetAfter) setPasswordOpen(true);
          }, t('personal.security.signedOutOthers'))
        }
      >
        <ul className='divide-y rounded-lg border'>
          {others.map((device) => (
            <li key={device.key} className='flex items-center gap-3 px-3 py-2'>
              <IconTile
                icon={iconOf(device)}
                tone={device.isNew ? 'amber' : 'slate'}
                size={32}
              />
              <span className='flex min-w-0 flex-col'>
                <span className='text-14 flex flex-wrap items-center gap-2 font-semibold'>
                  {name(device)}
                  {device.isNew ? (
                    <ToneChip tone='amber'>
                      {t('personal.me.devices.new')}
                    </ToneChip>
                  ) : null}
                </span>
                <span className='text-12 text-muted-foreground'>
                  {device.place ?? t('personal.me.devices.unknownPlace')},{' '}
                  {agoText(device.lastActiveAt, i18n.language)}
                  {device.sessions > 1
                    ? `, ${t('personal.me.devices.merged', { count: device.sessions })}`
                    : ''}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <label className='text-14 mt-3 flex items-start gap-2 pointer-coarse:min-h-11'>
          <Checkbox
            checked={resetAfter}
            onCheckedChange={(value) => setResetAfter(value === true)}
          />
          <span className='flex flex-col'>
            {t('personal.me.devices.resetAfter')}
            <span className='text-12 text-muted-foreground'>
              {others.some((device) => device.isNew)
                ? t('personal.me.devices.resetWhy')
                : t('personal.me.devices.resetOptional')}
            </span>
          </span>
        </label>
      </ConfirmDialog>
      <ConfirmDialog
        open={signOutOnly !== undefined}
        onClose={() => setSignOutOnly(undefined)}
        title={t('personal.me.devices.signOutTitle', {
          device: signOutOnly ? name(signOutOnly) : '',
        })}
        lead={<TileLead icon={LogOut} tone='rose' />}
        description={t('personal.me.devices.signOutText', {
          count: signOutOnly?.sessions ?? 0,
        })}
        confirmLabel={t('personal.security.signOut')}
        pendingLabel={t('personal.push.removing')}
        busy={busy}
        onConfirm={() => {
          const device = signOutOnly;
          if (!device) return;
          void run(async () => {
            for (const id of device.sessionIds)
              await api.request({
                path: `me/sessions/${encodeURIComponent(id)}/revoke`,
                method: 'POST',
              });
          }, t('personal.security.signedOut')).then(() =>
            setSignOutOnly(undefined),
          );
        }}
      />
      <ChangePasswordDialog
        open={passwordOpen}
        otherDevices={0}
        otherNames={[]}
        onClose={() => setPasswordOpen(false)}
        onChanged={reload}
      />
      {history ? <HistorySheet onClose={() => setHistory(false)} /> : null}
    </PageContainer>
  );
}

function iconOf(device: Pick<MyDevice, 'browser' | 'os'>) {
  const text = `${device.browser ?? ''} ${device.os ?? ''}`;
  if (/iPhone|iPad|Android|Mobile/iu.test(text)) return Smartphone;
  return /linux|mac/iu.test(device.os ?? '') ? Laptop : Monitor;
}

/** "Lịch sử đăng nhập 30 ngày" (M3): the successful sign-ins of the person's own account. */
function HistorySheet({
  onClose,
}: {
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const figure = useFigure<SignInList>('me/signIns');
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
                  <span className='text-12 text-muted-foreground'>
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

import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { DenseTable, DenseTableFrame } from '#components/dense-table';
import { FormDrawer } from '#components/overlay';
import { Button } from '#components/ui/button';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { Loading } from '#components/loading';
import {
  SYSTEM_ERRORS_PATH,
  type SystemErrorRoute,
} from '#hooks/use-system-status';
import { useListData } from '#hooks/use-list-data';

import { SettingsError } from '../shared.js';
import { featureKeyOf } from './error-features.js';
import { useFormatters } from './format.js';

/**
 * "Xem các lỗi": the routes that answered a server error in the last 24 hours, the most failures first, each with its
 * last time and a short sample of what went wrong. Read only; closing it changes nothing.
 */
export function ErrorsDrawer({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormatters();
  const read = useListData<{ data: SystemErrorRoute[] }>(SYSTEM_ERRORS_PATH, {
    active: open,
  });
  const routes = read.data?.data ?? [];
  return (
    <FormDrawer
      open={open}
      onClose={onClose}
      title={t('systemStatus.errorsDrawer.title')}
      footer={
        <div className='flex justify-end'>
          <Button
            variant='ghost'
            className='pointer-coarse:min-h-11'
            onClick={onClose}
          >
            {t('systemStatus.detail.close')}
          </Button>
        </div>
      }
    >
      <div className='space-y-3 pt-1'>
        <p className='text-sm text-pretty text-muted-foreground'>
          {t('systemStatus.errorsDrawer.note')}
        </p>
        <SettingsError error={read.error} retry={read.reload} />
        {read.loading && !read.data ? <Loading /> : null}
        {read.data && routes.length === 0 ? (
          <p className='text-sm text-muted-foreground'>
            {t('systemStatus.errorsDrawer.empty')}
          </p>
        ) : null}
        {routes.length ? (
          <DenseTableFrame>
            <DenseTable>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('systemStatus.errorsDrawer.route')}</TableHead>
                  <TableHead className='text-right'>
                    {t('systemStatus.errorsDrawer.count')}
                  </TableHead>
                  <TableHead>{t('systemStatus.errorsDrawer.last')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {routes.map((route) => (
                  <TableRow key={`${route.method} ${route.route}`}>
                    <TableCell className='max-w-0 min-w-40'>
                      <span className='block truncate font-medium'>
                        {t(
                          `systemStatus.v3.features.${featureKeyOf(route.route)}`,
                        )}
                      </span>
                      <span className='block truncate text-xs text-muted-foreground'>
                        {t('systemStatus.v3.errorsDrawerPattern', {
                          method: route.method,
                          route: route.route,
                        })}
                      </span>
                      {route.sample ? (
                        <span className='block truncate text-xs text-muted-foreground'>
                          {route.sample}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {route.count}
                    </TableCell>
                    <TableCell className='whitespace-nowrap tabular-nums'>
                      {format.dateTime(route.lastAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </DenseTable>
          </DenseTableFrame>
        ) : null}
      </div>
    </FormDrawer>
  );
}

/** "Xem cách bật sao lưu": two steps with the command to copy; nothing is sent anywhere. */
export function BackupGuideDrawer({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <FormDrawer
      open={open}
      onClose={onClose}
      title={t('systemStatus.backupGuide.title')}
      footer={
        <div className='flex justify-end'>
          <Button
            variant='ghost'
            className='pointer-coarse:min-h-11'
            onClick={onClose}
          >
            {t('systemStatus.detail.close')}
          </Button>
        </div>
      }
    >
      <ol className='space-y-4 pt-1 text-sm'>
        {(['try', 'schedule'] as const).map((step, index) => (
          <li key={step} className='space-y-1.5'>
            <p className='font-semibold'>
              {index + 1}. {t(`systemStatus.backupGuide.${step}`)}
            </p>
            <pre className='overflow-x-auto rounded-md border bg-muted px-3 py-2 text-xs'>
              {t(`systemStatus.backupGuide.${step}Command`, {
                script: 'scripts/deploy/backup.sh',
              })}
            </pre>
          </li>
        ))}
        <li className='text-muted-foreground'>
          {t('systemStatus.backupGuide.result')}
        </li>
      </ol>
    </FormDrawer>
  );
}

import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { RotateCcw } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { ConfirmDialog } from '#components/overlay';
import { Button } from '#components/ui/button';

import { tableName, tablePlace } from './table-names.js';

export interface SavedTable {
  readonly tableId: string;
  readonly kind: 'table' | 'drawer';
  readonly title:
    string | { readonly key: string; readonly ns?: string } | null;
  readonly hidden: number;
  readonly pinned: number;
  readonly widths: number;
  readonly views: number;
  readonly ordered: boolean;
}

/** "Bảng bạn đã chỉnh cột": each table by name with what was changed, and the way back to the default. */
export function SavedTables({
  tables,
  onChanged,
}: {
  readonly tables: readonly SavedTable[];
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const reset = async (ids: readonly string[]): Promise<void> => {
    setBusy(true);
    try {
      for (const id of ids)
        await api.request({
          path: `me/tableSettings/${encodeURIComponent(id)}`,
          method: 'DELETE',
        });
      toaster.show({
        type: 'success',
        title: t('personal.me.appearance.resetDone'),
      });
      setConfirming(false);
    } catch {
      toaster.show({ type: 'error', title: t('personal.security.failed') });
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const plainName = (table: SavedTable): string => {
    const { title } = table;
    const declared =
      // A declared title is a translation key, given as text or with its namespace.
      typeof title === 'string'
        ? t(title)
        : title
          ? t(title.key, { ns: title.ns })
          : undefined;
    return tableName(table.tableId, declared, i18n.language);
  };
  const names = tables.map(plainName);
  const name = (table: SavedTable): string => {
    const plain = plainName(table);
    return names.indexOf(plain) === names.lastIndexOf(plain)
      ? plain
      : `${plain}, ${tablePlace(table.tableId, i18n.language)}`;
  };
  const changes = (table: SavedTable): string => {
    const words = [
      ...(['hidden', 'pinned', 'widths', 'views'] as const)
        .filter((key) => table[key] > 0)
        .map((key) => t(`personal.me.appearance.${key}`, { n: table[key] })),
      ...(table.ordered ? [t('personal.me.appearance.ordered')] : []),
    ].join(', ');
    return words.charAt(0).toLocaleUpperCase(i18n.language) + words.slice(1);
  };

  return (
    <section aria-label={t('personal.me.appearance.tables')}>
      <div className='mb-2 flex flex-wrap items-center justify-between gap-x-3'>
        <h2 className='text-16 font-semibold tracking-tight @[640px]:text-[14.5px]'>
          {t('personal.me.appearance.tables')}
        </h2>
        <Button
          type='button'
          variant='link'
          disabled={busy}
          className='text-13 text-primary h-auto p-0 font-semibold pointer-coarse:min-h-11'
          onClick={() => setConfirming(true)}
        >
          {t('personal.me.appearance.resetAll')}
        </Button>
      </div>
      <ul className='bg-card max-h-[610px] divide-y overflow-y-auto rounded-[14px] border'>
        {tables.map((table) => (
          <li
            key={table.tableId}
            className='flex min-h-[57px] items-center gap-2 py-1.5 pr-2 pl-4'
          >
            <span className='flex min-w-0 flex-1 flex-col'>
              <b className='text-14 leading-tight font-semibold break-words'>
                {name(table)}
              </b>
              <small className='text-muted-foreground text-[12.5px]'>
                {changes(table)}
              </small>
            </span>
            <Button
              type='button'
              variant='ghost'
              disabled={busy}
              aria-label={`${t('personal.me.appearance.reset')}: ${name(table)}`}
              className='text-13 text-primary h-[32px] shrink-0 gap-1.5 px-2 font-semibold pointer-coarse:h-11'
              onClick={() => void reset([table.tableId])}
            >
              <RotateCcw aria-hidden className='size-3.5' />
              {t('personal.me.appearance.reset')}
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('personal.me.appearance.resetAllTitle')}
        description={t('personal.me.appearance.resetAllText')}
        confirmLabel={t('personal.me.appearance.resetAll')}
        pendingLabel={t('personal.push.removing')}
        busy={busy}
        onConfirm={() => void reset(tables.map((table) => table.tableId))}
      />
    </section>
  );
}

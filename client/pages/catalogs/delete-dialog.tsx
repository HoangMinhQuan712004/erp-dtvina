import {
  ApiClientError,
  useApiClient,
  useSubmission,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DocDialog } from '#components/document-form';
import { recordPath } from '#components/record-page/model';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { settleSubmission } from '#hooks/use-submissions';

import type { CatalogSubject } from './actions.js';
import type { CatalogPlace } from './modules.js';
import { useCatalogLinks } from './links.js';
import { useCatalogNoun } from './noun.js';

/** Where a record is named, from `GET …/usage` and from `RECORD_IN_USE` (`error.metadata`). */
interface Usage {
  readonly type: string;
  readonly title: string;
  readonly line?: string | null;
  readonly lineTitle?: string | null;
  readonly field: string;
  readonly count: number;
}

interface InUse {
  readonly count: number;
  readonly capped?: boolean;
  readonly usages: readonly Usage[];
}

function inUseOf(error: unknown): InUse | undefined {
  if (!(error instanceof ApiClientError)) return undefined;
  if (error.reason !== 'RECORD_IN_USE') return undefined;
  const metadata = (
    error.payload as { error?: { metadata?: Partial<InUse> } } | undefined
  )?.error?.metadata;
  return {
    count: Number(metadata?.count ?? 0),
    capped: metadata?.capped === true,
    usages: metadata?.usages ?? [],
  };
}

/**
 * "Xoá" of a catalog record (docs/design/accounting-ui.md, "Làm lại 4", "Hộp dùng chung"), a `sm` dialog that asks the
 * server first where the record is named. In use: a sentence saying where, and the one safe way out, "Ngừng dùng"; there is
 * no "Xoá" to press, so nothing dead is on screen. Not in use: "Xoá hẳn không khôi phục được", the red "Xoá", and a quiet
 * "Ngừng dùng thay vì xoá". A refusal the server still gives (something named it meanwhile) turns the dialog into the first
 * case. ERPNext refuses the delete the same way (`LinkExistsError`, frappe `delete_doc`) and offers `disabled` instead.
 */
export function DeleteDialog({
  place,
  subject,
  canDeactivate,
  onClose,
  onDeactivate,
  onDeleted,
  onFailed,
}: {
  readonly place: CatalogPlace;
  readonly subject: CatalogSubject;
  readonly canDeactivate: boolean;
  readonly onClose: () => void;
  readonly onDeactivate: () => Promise<void>;
  readonly onDeleted: () => Promise<void>;
  readonly onFailed: (error: unknown) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const noun = useCatalogNoun()(place.key);
  const links = useCatalogLinks(place.module);
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  // `undefined` while the server is asked; `null` when it could not answer (the delete is then tried and may refuse).
  const [inUse, setInUse] = useState<InUse | null>();

  useEffect(() => {
    let live = true;
    api
      .request<{ data: InUse }>({
        path: `${recordPath(place.key, subject.id)}/usage`,
      })
      .then(({ data }) => {
        if (live) setInUse(data.count > 0 ? data : null);
      })
      .catch(() => {
        if (live) setInUse(null);
      });
    return () => {
      live = false;
    };
  }, [api, place.key, subject.id]);

  const number = (value: number, capped?: boolean) =>
    `${new Intl.NumberFormat(i18n.language).format(value)}${capped ? '+' : ''}`;

  async function remove(): Promise<void> {
    setBusy(true);
    try {
      const path = recordPath(place.key, subject.id);
      const removed = await submission.run({ path }, (key, signal) =>
        api
          .request({
            path,
            method: 'DELETE',
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (removed) await onDeleted();
    } catch (error) {
      settleSubmission(submission, error);
      const used = inUseOf(error);
      if (used) setInUse(used);
      else onFailed(error);
    } finally {
      setBusy(false);
    }
  }

  function deactivate(): void {
    setBusy(true);
    void onDeactivate().finally(() => setBusy(false));
  }

  // One row per place that names the record: "3 hoá đơn bán", a link to that list already filtered to this record, as ERPNext
  // lists the documents of its LinkExistsError (R4-4). A place whose list the viewer may not open stays as plain words.
  const places = (inUse?.usages ?? []).map((usage) => {
    // A table's key never reaches the screen: a type or a line table without words is "nơi khác", or is left unsaid.
    const type = t(usage.title, {
      defaultValue: t('catalogForm.delete.elsewhere'),
    }).toLocaleLowerCase(i18n.language);
    // "items" is the goods of a paper and the prices of a price list; the other tables are called by their own title.
    const line = !usage.line
      ? ''
      : usage.lineTitle === 'catalogs.lines.items'
        ? t('catalogs.lineNouns.prices')
        : usage.line === 'items'
          ? t('catalogs.lineNouns.items')
          : t(usage.lineTitle ?? '', { defaultValue: '' }).toLocaleLowerCase(
              i18n.language,
            );
    const named = line ? t('catalogs.delete.usageLine', { type, line }) : type;
    // A stock paper names a warehouse twice: the row says which side, or two rows read the same.
    const side = /^(s|from|source)Warehouse/u.test(usage.field)
      ? 'fromWarehouse'
      : /^(t|to|target)Warehouse/u.test(usage.field)
        ? 'toWarehouse'
        : undefined;
    const name = side ? `${named}, ${t(`catalogForm.delete.${side}`)}` : named;
    const base = links.listPath(usage.type);
    const field = usage.line ? `${usage.line}.${usage.field}` : usage.field;
    return {
      key: `${usage.type}.${usage.line ?? ''}.${usage.field}`,
      text: `${number(usage.count)} ${name}`,
      to: base
        ? `${base}?${new URLSearchParams({
            filter: JSON.stringify([{ field, op: 'in', value: [subject.id] }]),
          })}`
        : undefined,
    };
  });

  const checking = inUse === undefined;
  const kind = t('catalogForm.delete.kind', { noun, code: subject.code });
  const dialogProps = {
    open: true,
    onClose,
    size: 'sm' as const,
    kind,
    title: subject.name,
    busy,
  };

  if (inUse)
    return (
      <DocDialog
        {...dialogProps}
        // Someone who may not turn it off (or a record already off) has nothing to press but "Đóng": no button is dead.
        primary={
          canDeactivate
            ? { label: t('catalogs.common.deactivate'), onSelect: deactivate }
            : { label: t('catalogForm.delete.close'), onSelect: onClose }
        }
      >
        <div className='grid gap-3 text-sm' data-slot='catalog-in-use'>
          <Alert variant='destructive'>
            <AlertDescription className='break-words'>
              {t('catalogForm.delete.usedBy')}
            </AlertDescription>
          </Alert>
          <ul data-slot='catalog-in-use-places' className='-mx-2 grid'>
            {places.map((entry) => (
              <li key={entry.key}>
                {entry.to ? (
                  <Link
                    to={entry.to}
                    onClick={onClose}
                    title={t('catalogForm.delete.openList')}
                    className='flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium text-foreground outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
                  >
                    <span className='min-w-0 flex-1 break-words underline decoration-1 underline-offset-4'>
                      {entry.text}
                    </span>
                    <ChevronRight
                      aria-hidden
                      className='size-4 shrink-0 text-muted-foreground'
                    />
                  </Link>
                ) : (
                  <span className='flex min-h-9 items-center px-2 text-sm'>
                    {entry.text}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className='text-muted-foreground'>
            {canDeactivate
              ? t('catalogForm.delete.deactivateHint', { noun })
              : t('catalogForm.delete.cannotDeactivate')}
          </p>
        </div>
      </DocDialog>
    );

  return (
    <DocDialog
      {...dialogProps}
      note={
        canDeactivate && !checking ? (
          <Button
            type='button'
            variant='link'
            className='h-auto p-0 text-[12.5px] pointer-coarse:min-h-11'
            disabled={busy}
            onClick={deactivate}
          >
            {t('catalogForm.delete.instead')}
          </Button>
        ) : undefined
      }
      primary={{
        label: t('catalogForm.delete.remove'),
        destructive: true,
        disabled: checking,
        onSelect: () => void remove(),
      }}
    >
      {checking ? (
        <div className='grid gap-2' aria-busy='true'>
          <Skeleton className='h-4 w-3/4' />
          <span className='sr-only'>{t('catalogForm.delete.checking')}</span>
        </div>
      ) : (
        <p className='text-sm'>{t('catalogForm.delete.free')}</p>
      )}
    </DocDialog>
  );
}

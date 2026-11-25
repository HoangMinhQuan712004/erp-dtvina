import {
  ApiClientError,
  useApiClient,
  useSubmission,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DangerDialog, type DangerOption } from '#components/overlay';
import { recordPath } from '#components/record-page/model';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { settleSubmission } from '#hooks/use-submissions';

import type { CatalogSubject } from './actions.js';
import type { CatalogPlace } from './modules.js';
import { useCatalogNoun } from './noun.js';

/** Where a record is named, from `RECORD_IN_USE` (`error.metadata`). */
interface Usage {
  readonly type: string;
  readonly title: string;
  readonly line?: string | null;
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
 * "Xoá": taking the record out of use is offered first and already chosen. A record something names cannot be deleted;
 * the server's refusal stays in the dialog, listing where it is used.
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
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  const [inUse, setInUse] = useState<InUse>();
  const count = (value: number, capped?: boolean) =>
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

  const refusal = inUse ? (
    <Alert variant='destructive' data-slot='catalog-in-use'>
      <CircleAlert />
      <AlertTitle className='break-words'>
        {t('catalogs.delete.inUse', {
          code: subject.code,
          places: count(inUse.count, inUse.capped),
        })}
      </AlertTitle>
      <AlertDescription>
        <ul className='flex flex-col'>
          {inUse.usages.map((usage) => {
            const type = t(usage.title, { defaultValue: usage.type });
            return (
              <li key={`${usage.type}.${usage.line ?? ''}.${usage.field}`}>
                {t('catalogs.delete.usage', {
                  place: usage.line
                    ? t('catalogs.delete.usageLine', {
                        type,
                        line: t(`catalogs.lineNouns.${usage.line}`, {
                          defaultValue: usage.line,
                        }),
                      })
                    : type,
                  count: count(usage.count),
                })}
              </li>
            );
          })}
        </ul>
        {canDeactivate ? <p>{t('catalogs.delete.deactivateInstead')}</p> : null}
      </AlertDescription>
    </Alert>
  ) : null;

  const options: DangerOption[] = [
    ...(canDeactivate
      ? [
          {
            value: 'deactivate',
            label: t('catalogs.common.deactivate'),
            description: t('catalogs.delete.deactivateText'),
            action: t('catalogs.common.deactivate'),
          },
        ]
      : []),
    {
      value: 'delete',
      label: t('catalogs.delete.permanent'),
      description: t('catalogs.delete.permanentText'),
      action: t('catalogs.delete.action', { noun }),
      destructive: true,
      note: t('catalogs.delete.note'),
      disabled: Boolean(inUse),
      after: refusal,
    },
  ];

  return (
    <DangerDialog
      open
      onClose={onClose}
      size='sm'
      busy={busy}
      eyebrow={t('catalogs.delete.action', { noun })}
      title={`${subject.code} ${subject.name}`}
      options={options}
      // With nothing safe to offer, a refused delete leaves nothing to press.
      disabled={Boolean(inUse) && !canDeactivate}
      onConfirm={(value) => {
        if (value === 'delete') void remove();
        else {
          setBusy(true);
          void onDeactivate().finally(() => setBusy(false));
        }
      }}
    />
  );
}

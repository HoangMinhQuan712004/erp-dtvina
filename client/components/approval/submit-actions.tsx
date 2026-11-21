import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Send, Undo2 } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

interface ProcessTransition {
  readonly name: string;
  readonly allowed: boolean;
  readonly permitted: boolean;
  readonly blockers: readonly {
    readonly code: string;
    readonly message: string;
  }[];
}

interface ProcessView {
  readonly status: string;
  readonly version: number;
  readonly submitLabel: 'submit' | 'confirm';
  readonly transitions: readonly ProcessTransition[];
}

function reasonOf(error: unknown): string | undefined {
  return (error as { reason?: string } | null)?.reason ?? undefined;
}

/**
 * Gửi duyệt and Rút lại for a record page (approval.md, "Giao diện: chi tiết"): the primary button reads "Gửi duyệt",
 * or "Xác nhận" when no active flow of the type has a level; Rút lại shows while nobody has decided. What the
 * document's process allows the viewer decides which show (`GET …/process`); the server checks again.
 */
export function ApprovalSubmitActions({
  type,
  recordId,
  onChanged,
  className,
}: {
  readonly type: string;
  readonly recordId: string;
  /** After a step: read the document again. */
  readonly onChanged?: () => void;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const process = useListData<{ data: ProcessView }>(
    `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/process`,
  );
  const [busy, setBusy] = useState<string | null>(null);
  // One id per click, so a retried request changes nothing the second time.
  const requestRef = useRef<string | null>(null);
  const view = process.data?.data;
  if (!view) return null;
  const submit = view.transitions.find(
    (item) => item.name === 'submit' && item.allowed,
  );
  const withdraw = view.transitions.find(
    (item) => item.name === 'withdraw' && item.allowed,
  );
  if (!submit && !withdraw) return null;

  async function fire(name: string): Promise<void> {
    if (!view) return;
    setBusy(name);
    requestRef.current ??= createUuid();
    try {
      await api.request({
        path: `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/transitions/${name}`,
        method: 'POST',
        json: { expectVersion: view.version, requestId: requestRef.current },
      });
      requestRef.current = null;
      toaster.show({
        type: 'success',
        title: t(
          name === 'withdraw'
            ? 'approval.submit.withdrawn'
            : view.submitLabel === 'confirm'
              ? 'approval.submit.confirmed'
              : 'approval.submit.submitted',
        ),
      });
      process.reload();
      onChanged?.();
    } catch (error) {
      requestRef.current = null;
      const reason = reasonOf(error);
      toaster.show({
        type: 'error',
        // The document refusals are worded in `docs.errors.*` (APPROVERS_NOT_FOUND, APPROVAL_DECIDED, CONFLICT…).
        title: reason
          ? t(`docs.errors.${reason}`, {
              defaultValue: t('approval.submit.failed'),
            })
          : t('approval.submit.failed'),
      });
      process.reload();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {withdraw ? (
        <Button
          variant='outline'
          className='pointer-coarse:min-h-11'
          disabled={busy !== null}
          onClick={() => void fire('withdraw')}
        >
          <Undo2 aria-hidden />
          {t('approval.submit.withdraw')}
        </Button>
      ) : null}
      {submit ? (
        <Button
          className='pointer-coarse:min-h-11'
          disabled={busy !== null}
          onClick={() => void fire('submit')}
        >
          <Send aria-hidden />
          {t(
            view.submitLabel === 'confirm'
              ? 'approval.submit.confirm'
              : 'approval.submit.submit',
          )}
        </Button>
      ) : null}
    </div>
  );
}

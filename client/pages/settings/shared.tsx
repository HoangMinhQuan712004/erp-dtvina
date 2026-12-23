import { ListRecoveryError } from '#hooks/use-table-url-state';
import { ApiClientError } from '@nocobase/app-client';
import { Link } from 'react-router';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { ConfirmDialog } from '#components/overlay';
import { Button } from '#components/ui/button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { ErrorCodeDescription } from '#components/error-code';

/** A refusal whose words already say which right is missing (client/lib/right-refusal.ts). */
const namesMissingRight = (error: unknown): boolean =>
  error instanceof ApiClientError &&
  error.reason === 'ROLE_PROTECTED' &&
  Boolean(
    (error.payload as { error?: { metadata?: { missingLevel?: string } } })
      ?.error?.metadata?.missingLevel,
  );

export function SettingsError({
  error,
  retry,
  inline = false,
}: {
  readonly error: unknown;
  readonly retry?: () => void;
  readonly inline?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!error) return null;
  const status: unknown =
    typeof error === 'object' && error !== null
      ? Reflect.get(error, 'status')
      : undefined;
  const content = (
    <>
      {error instanceof ListRecoveryError || namesMissingRight(error)
        ? (error as Error).message
        : t(
            status === 400
              ? 'settings.invalidRequest'
              : status === 401
                ? 'settings.sessionEnded'
                : status === 403
                  ? 'settings.denied'
                  : status === 404
                    ? 'settings.missing'
                    : status === 409
                      ? error instanceof ApiClientError &&
                        error.reason === 'USER_IDENTITY_CONFLICT'
                        ? 'settings.identityConflict'
                        : 'settings.conflict'
                      : 'settings.failed',
          )}
      {/* Application change (docs/design/logging.md): the failed request's code, to quote to support. */}
      {error instanceof ApiClientError && error.requestId && (
        <ErrorCodeDescription requestId={error.requestId} />
      )}
      {status === 401 && (
        <Button
          variant='outline'
          nativeButton={false}
          render={<Link to='/login' />}
        >
          {t('settings.signInAgain')}
        </Button>
      )}
      {retry && ![400, 401, 403, 404, 409].includes(Number(status)) && (
        <Button variant='outline' size='sm' onClick={retry}>
          {t('settings.retry')}
        </Button>
      )}
    </>
  );
  return inline ? (
    content
  ) : (
    <Alert variant='destructive'>
      <AlertDescription>{content}</AlertDescription>
    </Alert>
  );
}
export function SettingsLoading(): ReactElement {
  const { t } = useTranslation();
  return (
    <div aria-label={t('settings.loading')} className='flex flex-col gap-3'>
      <Skeleton className='h-10 w-full' />
      <Skeleton className='h-20 w-full' />
      <Skeleton className='h-20 w-full' />
    </div>
  );
}
/**
 * A one-question confirmation. Since 2026-11-25 it is the identity dialog (`ConfirmDialog`, docs/design/dialogs.md,
 * "Nguy hiểm"): the lead and the question in the head, the sentences in the body, a footer whose primary button names
 * the task, solid red when `destructive`. Callers keep this signature; pass `eyebrow` (the task) where it helps.
 */
export function ConfirmAction({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  error,
  busy,
  onCancel,
  onConfirm,
  destructive = true,
  eyebrow,
  lead,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly description: ReactNode;
  readonly confirmLabel?: string;
  /** The words of the way back; "Huỷ" unless a question needs its own ("Tiếp tục sửa"). */
  readonly cancelLabel?: string;
  readonly error?: ReactNode;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  /** Red only for an action that removes or locks something; re-enabling an account confirms in the primary colour. */
  readonly destructive?: boolean;
  /** The task in a small line above the question ("Xoá bình luận"). */
  readonly eyebrow?: ReactNode;
  /** Replaces the default tile (red warning for a danger, a question mark otherwise). */
  readonly lead?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open={open}
      onClose={onCancel}
      title={title}
      eyebrow={eyebrow}
      lead={lead}
      description={description}
      error={error}
      busy={busy}
      tone={destructive ? 'danger' : 'neutral'}
      confirmLabel={confirmLabel ?? t('settings.confirm')}
      cancelLabel={cancelLabel}
      onConfirm={onConfirm}
    />
  );
}

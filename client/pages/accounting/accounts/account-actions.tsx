import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, ChevronDown, Zap } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { operationKey } from '#lib/server-clock';
import { CatalogPicker } from '#components/catalog-picker';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import type { RecordPageContextValue } from '#components/record-page/context';
import { recordPath } from '#components/record-page/model';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { announceDataChange } from '#hooks/use-data-changes';

import { catalogModule } from '../../catalogs/modules.js';

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** The reason a refused request carries, in the person's words. */
function failureOf(
  t: (key: string, options?: Record<string, unknown>) => string,
  error: unknown,
): string {
  const reason = (error as { reason?: string } | null)?.reason;
  return t(`docs.errors.${reason}`, {
    defaultValue: t('accounting.accountActions.failed'),
  });
}

type Asking = 'merge' | 'rename';

/**
 * The "Actions" menu of an account's form (account.js): "Merge Account", "Update Account Name / Number" and, for an account that is
 * not a root, "Convert to Non-Group" or "Convert to Group". The number, the name and the group flag are not typed on a saved
 * account (account.js `toggle_enable`/`toggle_display`): these are the way to change them. Each is a request of its own to the
 * server, which holds the rules (`ACCOUNTING_ACCOUNT_*`).
 */
export function AccountActions({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [asking, setAsking] = useState<Asking>();
  const [busy, setBusy] = useState(false);
  const record = page.bundle.record;
  const id = text(record.id);
  const isGroup = record.isGroup === true;
  const root = !text(record.parentAccount);
  if (!page.bundle.permissions.update) return null;

  async function send(
    path: string,
    json: Record<string, unknown>,
    method: 'PATCH' | 'POST',
  ): Promise<void> {
    await api.request({
      path,
      method,
      json,
      headers: { 'Idempotency-Key': operationKey() },
    });
  }

  async function convert(): Promise<void> {
    setBusy(true);
    try {
      await send(
        recordPath('account', id),
        { values: { isGroup: !isGroup } },
        'PATCH',
      );
      announceDataChange({ scopes: ['documents/account'] });
      page.reload();
      toaster.show({
        type: 'success',
        title: t(
          isGroup
            ? 'accounting.accountActions.convertedToLedger'
            : 'accounting.accountActions.convertedToGroup',
        ),
      });
    } catch (error) {
      toaster.show({ type: 'error', title: failureOf(t, error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type='button'
              variant='outline'
              data-action='account-actions'
              disabled={busy}
              aria-busy={busy}
              className='pointer-coarse:min-h-11'
            />
          }
        >
          <Zap data-icon='inline-start' aria-hidden />
          {t('accounting.accountActions.menu')}
          <ChevronDown data-icon='inline-end' aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='min-w-56'>
          <DropdownMenuItem
            className='pointer-coarse:min-h-11'
            onClick={() => setAsking('merge')}
          >
            {t('accounting.accountActions.merge')}
          </DropdownMenuItem>
          <DropdownMenuItem
            className='pointer-coarse:min-h-11'
            onClick={() => setAsking('rename')}
          >
            {t('accounting.accountActions.rename')}
          </DropdownMenuItem>
          {root ? null : (
            <DropdownMenuItem
              className='pointer-coarse:min-h-11'
              onClick={() => void convert()}
            >
              {t(
                isGroup
                  ? 'accounting.accountActions.toLedger'
                  : 'accounting.accountActions.toGroup',
              )}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <MergeDialog
        // A new key each time it opens: the choice starts blank.
        key={`merge-${asking === 'merge'}`}
        open={asking === 'merge'}
        number={text(record.accountNumber)}
        name={text(record.name)}
        isGroup={isGroup}
        onClose={() => setAsking(undefined)}
        onDone={async (into) => {
          try {
            await send('accounting/accounts/merge', { from: id, into }, 'POST');
            announceDataChange({ scopes: ['documents/account'] });
            setAsking(undefined);
            toaster.show({
              type: 'success',
              title: t('accounting.accountActions.merged'),
            });
            // account.js: the form of the account that remains opens.
            const target = page.linkTo('account', into);
            if (target) await navigate(target);
            return undefined;
          } catch (error) {
            return failureOf(t, error);
          }
        }}
      />
      <RenameDialog
        key={`rename-${asking === 'rename'}`}
        open={asking === 'rename'}
        name={text(record.name)}
        number={text(record.accountNumber)}
        onClose={() => setAsking(undefined)}
        onDone={async (values) => {
          try {
            await send(
              recordPath('account', id),
              { values, mark: 'keep' },
              'PATCH',
            );
            announceDataChange({ scopes: ['documents/account'] });
            page.reload();
            setAsking(undefined);
            toaster.show({
              type: 'success',
              title: t('accounting.accountActions.renamed'),
            });
            return undefined;
          } catch (error) {
            return failureOf(t, error);
          }
        }}
      />
    </>
  );
}

/** "Merge with Existing Account": the account that stays. */
function MergeDialog({
  open,
  number,
  name,
  isGroup,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly number: string;
  readonly name: string;
  /** Only an account of the same kind can be merged: the groups are listed for a group, the ledger accounts for a ledger. */
  readonly isGroup: boolean;
  readonly onClose: () => void;
  readonly onDone: (into: string) => Promise<string | undefined>;
}): ReactElement {
  const { t } = useTranslation();
  const [into, setInto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  async function go(): Promise<void> {
    if (!into) {
      setFailure(t('accounting.accountActions.intoRequired'));
      return;
    }
    setBusy(true);
    setFailure(undefined);
    try {
      const failed = await onDone(into);
      if (failed) setFailure(failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={BookOpenText} tone='amber' />}
          eyebrow={t('accounting.accountActions.menu')}
          title={t('accounting.accountActions.mergeTitle')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('accounting.accountActions.mergeAction'),
            busy,
            onClick: () => void go(),
          }}
        />
      }
    >
      <FormSection
        description={t('accounting.accountActions.mergeText', {
          account: [number, name].filter(Boolean).join(' '),
        })}
      >
        <div className='flex flex-col gap-1.5'>
          <label htmlFor='account-merge-into' className='text-sm font-medium'>
            {t('accounting.accountActions.into')}
          </label>
          <CatalogPicker
            id='account-merge-into'
            label={t('accounting.accountActions.into')}
            noun={t('accounting.accountActions.noun')}
            source={
              isGroup
                ? 'documents/account/options/parentAccount'
                : 'accounting/options/account'
            }
            value={into}
            icon={BookOpenText}
            tone={catalogModule('accounting').tone}
            invalid={Boolean(failure) && !into}
            onChange={(next) => setInto(next)}
          />
        </div>
        {failure ? (
          <p role='alert' className='text-[13px] text-destructive'>
            {failure}
          </p>
        ) : null}
      </FormSection>
    </FormDialog>
  );
}

/** "Update Account Number / Name". */
function RenameDialog({
  open,
  name,
  number,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly name: string;
  readonly number: string;
  readonly onClose: () => void;
  readonly onDone: (values: {
    name: string;
    accountNumber: string | null;
  }) => Promise<string | undefined>;
}): ReactElement {
  const { t } = useTranslation();
  const [newName, setNewName] = useState(name);
  const [newNumber, setNewNumber] = useState(number);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  async function go(): Promise<void> {
    if (!newName.trim()) {
      setFailure(t('accounting.accountActions.nameRequired'));
      return;
    }
    // account.js: nothing changed, nothing is sent.
    if (newName.trim() === name && newNumber.trim() === number) {
      onClose();
      return;
    }
    setBusy(true);
    setFailure(undefined);
    try {
      const failed = await onDone({
        name: newName.trim(),
        accountNumber: newNumber.trim() || null,
      });
      if (failed) setFailure(failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={BookOpenText} tone='amber' />}
          eyebrow={t('accounting.accountActions.menu')}
          title={t('accounting.accountActions.renameTitle')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('accounting.accountActions.renameAction'),
            busy,
            onClick: () => void go(),
          }}
        />
      }
    >
      <FormSection>
        <div className='flex flex-col gap-1.5'>
          <label htmlFor='account-new-name' className='text-sm font-medium'>
            {t('accounting.accountActions.accountName')}
          </label>
          <Input
            id='account-new-name'
            value={newName}
            maxLength={140}
            onChange={(event) => setNewName(event.target.value)}
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <label htmlFor='account-new-number' className='text-sm font-medium'>
            {t('accounting.accountActions.accountNumber')}
          </label>
          <Input
            id='account-new-number'
            value={newNumber}
            maxLength={140}
            onChange={(event) => setNewNumber(event.target.value)}
          />
        </div>
        {failure ? (
          <p role='alert' className='text-[13px] text-destructive'>
            {failure}
          </p>
        ) : null}
      </FormSection>
    </FormDialog>
  );
}

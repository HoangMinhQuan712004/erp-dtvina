/** "Thêm vai trò" (mock `mo-vt-4-them`): a name, the role it is most like, then its page. */
import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import { Check, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { FormDialog, OverlayFooter } from '#components/overlay';
import { OverlayHeader } from '#components/overlay/overlay-header';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import { ROLES_PATH, useTitle } from '../data.js';
import { errorKey, type RoleSummary } from '../model.js';
import { useWord } from './look.js';

export default function AddRoleDialog({
  roles,
  bars,
  look,
  onClose,
}: {
  readonly roles: readonly RoleSummary[];
  readonly look: (role: RoleSummary) => readonly [LucideIcon, Tone];
  readonly bars: (role: RoleSummary) => ReactNode;
  readonly onClose: () => void;
}): ReactElement {
  const word = useWord();
  const { t } = useTranslation();
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  // Said under the name it is about; the box is brought back into view, the cursor in it.
  const [nameError, setNameError] = useState<string>();
  const title = useTitle();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [like, setLike] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const refuseName = (message: string): void => {
    setNameError(message);
    nameRef.current?.focus({ preventScroll: true });
    nameRef.current?.scrollIntoView({ block: 'center' });
  };

  /** `from` is the role to copy; null starts from nothing. */
  const create = async (from: string | null) => {
    if (!name.trim()) {
      refuseName(word('add.nameMissing'));
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      // The code is never shown in the short edition; it only has to be unique.
      const key = `role_${Date.now().toString(36)}`;
      await api.request({
        path: ROLES_PATH,
        method: 'POST',
        json: {
          key,
          title: name.trim(),
          ...(from ? { copyFrom: from } : {}),
        },
      });
      toaster.show({ type: 'success', title: word('add.done') });
      void navigate(`?role=${key}`);
    } catch (failure) {
      setBusy(false);
      if (
        failure instanceof ApiClientError &&
        failure.reason === 'ROLE_NAME_EXISTS'
      ) {
        refuseName(t('permissionAdmin.errors.ROLE_NAME_EXISTS'));
        return;
      }
      const known = errorKey(failure);
      setError(
        known
          ? t(known)
          : failure instanceof Error
            ? failure.message
            : String(failure),
      );
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      busy={busy}
      size='xl'
      header={<OverlayHeader title={word('add.title')} />}
      footer={
        <OverlayFooter
          cancelLabel={word('add.cancel')}
          cleanText=''
          primary={{
            label: word('add.create'),
            onClick: () => void create(like),
            busy,
          }}
          extra={
            <Button
              variant='link'
              className='h-auto justify-start p-0'
              disabled={busy}
              onClick={() => void create(null)}
            >
              {word('add.blank')}
            </Button>
          }
        />
      }
    >
      <div className='grid gap-4'>
        <div className='grid gap-1'>
          <label className='grid gap-1 text-13 font-semibold text-muted-foreground'>
            {word('add.name')}
            <Input
              ref={nameRef}
              autoFocus
              value={name}
              maxLength={120}
              aria-invalid={Boolean(nameError) || undefined}
              aria-describedby={nameError ? `${id}-error` : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(undefined);
              }}
            />
          </label>
          {nameError ? (
            <p
              id={`${id}-error`}
              role='alert'
              className='text-13 text-destructive'
            >
              {nameError}
            </p>
          ) : null}
        </div>
        <div className='grid gap-2'>
          <span className='text-13 font-semibold text-muted-foreground'>
            {word('add.like')}
          </span>
          <div
            role='radiogroup'
            className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'
          >
            {roles.map((role) => (
              <button
                key={role.key}
                type='button'
                role='radio'
                aria-checked={like === role.key}
                onClick={() => setLike(like === role.key ? null : role.key)}
                className={cn(
                  'grid gap-2 rounded-xl border p-3 text-left',
                  like === role.key && 'border-2 border-primary bg-primary/5',
                )}
              >
                <span className='flex items-center gap-2'>
                  <IconTile
                    icon={look(role)[0]}
                    tone={look(role)[1]}
                    size={32}
                  />
                  <span className='flex-1 text-14 font-semibold'>
                    {title(role.title, role.key)}
                  </span>
                  {like === role.key ? (
                    <Check aria-hidden className='size-4 text-primary' />
                  ) : null}
                </span>
                {bars(role)}
              </button>
            ))}
          </div>
        </div>
        {error ? (
          <p role='alert' className='text-13 text-destructive'>
            {error}
          </p>
        ) : null}
      </div>
    </FormDialog>
  );
}

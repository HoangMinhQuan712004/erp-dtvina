/** "Thêm vai trò" (mock `mo-vt-4-them`): a name, the role it is most like, then its page. */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Check, ShieldCheck } from 'lucide-react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { FormDialog, OverlayFooter } from '#components/overlay';
import { OverlayHeader } from '#components/overlay/overlay-header';
import { toneOf, type Tone } from '#components/tone';
import { Input } from '#components/ui/input';

import { ROLES_PATH, useTitle } from '../data.js';
import type { RoleSummary } from '../model.js';
import { useWord } from './look.js';

export default function AddRoleDialog({
  roles,
  bars,
  onClose,
}: {
  readonly roles: readonly RoleSummary[];
  readonly bars: (role: RoleSummary) => ReactNode;
  readonly onClose: () => void;
}): ReactElement {
  const word = useWord();
  const title = useTitle();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [like, setLike] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const create = async () => {
    if (!name.trim()) {
      setError(word('add.nameMissing'));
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
          ...(like ? { copyFrom: like } : {}),
        },
      });
      toaster.show({ type: 'success', title: word('add.done') });
      void navigate(`?role=${key}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      busy={busy}
      header={<OverlayHeader title={word('add.title')} />}
      footer={
        <OverlayFooter
          cancelLabel={word('add.cancel')}
          cleanText=''
          primary={{
            label: word('add.create'),
            onClick: () => void create(),
            busy,
          }}
        />
      }
    >
      <div className='grid gap-4'>
        <label className='grid gap-1 text-13 font-semibold text-muted-foreground'>
          {word('add.name')}
          <Input
            autoFocus
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className='grid gap-2'>
          <span className='text-13 font-semibold text-muted-foreground'>
            {word('add.like')}
          </span>
          <div role='radiogroup' className='grid gap-2 sm:grid-cols-2'>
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
                    icon={ShieldCheck}
                    tone={(role.tone as Tone | null) ?? toneOf(role.key)}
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
          <p className='text-13 text-muted-foreground'>{word('add.blank')}</p>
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

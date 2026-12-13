import { useTranslation } from '@nocobase/i18n/client';
import type { ManagedUser } from '@nocobase/app-plugin-users/client/user-client';
import { UserPlus } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { FormDialog, OverlayHeader, TileLead } from '#components/overlay';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';

import { useCreatePane } from './create-pane.js';
import { useInvitePane } from './invite-pane.js';

export type AddPersonWay = 'invite' | 'create';

/**
 * "Thêm người" (cai-dat-5-man-v2, 03-them-nguoi-*): ONE dialog for the two ways of adding someone, replacing the
 * buttons "Mời" and "Người dùng mới". The two cards at the top switch the form below in place: "Gửi lời mời qua email"
 * (addresses and starting roles; the person sets their own password) or "Tạo tài khoản ngay" (name, sign-in name,
 * email, password; you hand the account over). Both forms keep what each had on its own: the invitation result list,
 * the field errors naming who holds a taken email, the first unit. A way the viewer may not use is not offered; the
 * page opens the dialog straight on the one that is left. What was typed in one way survives a switch to the other.
 */
export function AddPersonDialog({
  ways,
  onClose,
  onCreated,
  pendingEmails,
  profileHref,
  listHref,
}: {
  readonly ways: readonly AddPersonWay[];
  /** `changed` when an invitation was sent. */
  readonly onClose: (changed: boolean) => void;
  /** An account was created; the page opens its profile on the Quyền tab. */
  readonly onCreated: (user: ManagedUser, unitFailed: boolean) => void;
  readonly pendingEmails?: ReadonlySet<string>;
  readonly profileHref?: (userId: string) => string;
  readonly listHref?: string;
}): ReactElement {
  const { t } = useTranslation();
  const groupId = useId();
  const [way, setWay] = useState<AddPersonWay>(ways[0] ?? 'invite');
  const invite = useInvitePane({
    onClose,
    pendingEmails,
    profileHref,
    listHref,
  });
  const create = useCreatePane({ onCreated });
  const pane = way === 'invite' ? invite : create;
  // Once the invitations are sent the result list replaces the form, and the choice goes with it.
  const showResults = way === 'invite' && invite.results;
  return (
    <FormDialog
      open
      onClose={() => invite.close()}
      size='md'
      busy={pane.busy}
      dirty={invite.dirty || create.dirty}
      header={
        <OverlayHeader
          lead={
            <TileLead
              icon={UserPlus}
              tone='blue'
              label={t('userAdmin.addPerson.title')}
            />
          }
          title={
            showResults
              ? t('userAdmin.invite.resultTitle')
              : t('userAdmin.addPerson.title')
          }
        />
      }
      footer={pane.footer}
    >
      <div className='flex flex-col gap-5'>
        {ways.length > 1 && !showResults ? (
          <RadioGroup
            aria-label={t('userAdmin.addPerson.title')}
            value={way}
            onValueChange={(value) => setWay(value as AddPersonWay)}
            className='grid-cols-1 gap-3 sm:grid-cols-2'
          >
            {ways.map((option) => {
              const id = `${groupId}-${option}`;
              return (
                <label
                  key={option}
                  htmlFor={id}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border bg-card p-3',
                    way === option && 'border-primary ring-1 ring-primary',
                  )}
                >
                  <RadioGroupItem id={id} value={option} className='mt-0.5' />
                  <span className='flex min-w-0 flex-col gap-0.5'>
                    <span className='text-14 font-semibold'>
                      {t(`userAdmin.addPerson.${option}.title`)}
                    </span>
                    <span className='text-13 text-muted-foreground'>
                      {t(`userAdmin.addPerson.${option}.hint`)}
                    </span>
                  </span>
                </label>
              );
            })}
          </RadioGroup>
        ) : null}
        {pane.body}
      </div>
    </FormDialog>
  );
}

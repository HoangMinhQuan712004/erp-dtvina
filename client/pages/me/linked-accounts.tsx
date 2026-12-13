import { useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { UserRound } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { cn } from 'cn';

import { unwrap, type AccountItem, type Provider } from './auth-util.js';

const toneOf = (index: number): Tone =>
  (['violet', 'cyan', 'magenta', 'teal'] as const)[index % 4];

/**
 * The linked accounts of the person (Google and the other sign-in providers the company allows), as the dialog that
 * "Cách đăng nhập › Quản lý" opens. Link sends the person to the provider and back; Gỡ liên kết removes the link. The
 * same two Better Auth calls the old page made, so nothing about linking is lost by moving it.
 */
export function LinkedAccountsDialog({
  open,
  onClose,
  providers,
  accounts,
  reload,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly providers: readonly Provider[];
  readonly accounts: readonly AccountItem[];
  readonly reload: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { client } = useAuthentication();
  const toaster = useToaster();
  const [busy, setBusy] = useState<string | undefined>();
  const others = accounts.filter(
    (account) => account.providerId !== 'credential',
  );
  const act = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await action();
      reload();
    } catch {
      toaster.show({ type: 'error', title: t('personal.security.failed') });
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('personal.me.check.method.dialogTitle')}</DialogTitle>
          <DialogDescription>
            {t('personal.me.check.method.dialogText')}
          </DialogDescription>
        </DialogHeader>
        <ul className='divide-y rounded-lg border'>
          {providers.map((provider, index) => {
            const account = others.find(
              (item) => item.providerId === provider.id,
            );
            return (
              <li
                key={provider.id}
                data-testid={`linked-account-${provider.id}`}
                className='flex items-center gap-3 px-3 py-3'
              >
                <IconTile icon={UserRound} tone={toneOf(index)} size={32} />
                <span className='text-14 min-w-0 flex-1 font-medium wrap-anywhere'>
                  {provider.title ?? provider.name ?? provider.id}
                </span>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={busy !== undefined}
                  className={cn(
                    'pointer-coarse:min-h-11',
                    account && 'text-destructive',
                  )}
                  onClick={() =>
                    void act(provider.id, () =>
                      account
                        ? unwrap(
                            client.unlinkAccount({ accountId: account.id }),
                          )
                        : unwrap(
                            client.linkSocial({
                              provider: provider.id,
                              callbackURL: window.location.href,
                            }),
                          ).then((result) => {
                            const url = (result as { url?: string } | null)
                              ?.url;
                            if (url) window.location.assign(url);
                          }),
                    )
                  }
                >
                  {account
                    ? t('personal.security.unlink')
                    : t('personal.security.link')}
                </Button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

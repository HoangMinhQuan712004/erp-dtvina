import { useAuthenticationErrorResolver } from '@nocobase/app-plugin-authentication/client/actions';
import {
  ApiClientError,
  useApiClient,
  useClientApplication,
  usePersonalSettingsNavigation,
  useToaster,
  type ApiClient,
} from '@nocobase/app-client';
import { paperList, settlePendingDecisions } from '#lib/pending-decisions';
import { useTranslation } from '@nocobase/i18n/client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import {
  rememberDevice,
  unsubscribeDevice,
} from '@nocobase/app-plugin-notification-web-push/client';
import {
  ChevronLeft,
  KeyRound,
  LogOut,
  UserCog,
  UserRound,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useHref, useNavigate } from 'react-router';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

import { initialsOf } from '#components/person-initials';
import { useIsMobile } from '#hooks/use-mobile';

import { ThemeSettings } from '../../theme/index.js';
import { LanguageSwitcher } from './language-switcher.js';

/**
 * Application change (Web Push): removes this browser's push subscription before sign-out. A device already removed
 * from another browser answers 404; forget it locally and still unsubscribe the browser, so sign-out is not blocked.
 */
async function unsubscribePushDevice(
  api: Pick<ApiClient, 'request'>,
  base: string,
  userId: string,
): Promise<void> {
  try {
    await unsubscribeDevice(api, base, userId);
  } catch (error) {
    if (!(error instanceof ApiClientError && error.status === 404)) throw error;
    rememberDevice(base, userId, null);
    await unsubscribeDevice(api, base, userId);
  }
}

// A pointer that really moved this recently counts as the cause of a hover. 250 ms covers a move that crosses the
// avatar and the browser's delivery of the enter event; a layout change under a still pointer arrives much later.
const HOVER_MOVE_WINDOW_MS = 250;

/**
 * Application change (account menu opened by itself after closing a record): the avatar opens its menu on hover
 * (`openOnHover`, no delay). A drawer's × sits exactly over the avatar, so when the drawer closes and unmounts, the
 * browser sends `pointerenter` to the avatar for a pointer that has not moved (`movementX/Y` = 0), and the menu opened
 * by itself. Hover counts only when the pointer really moved just before; a click, a key or the touch tap still open it.
 */
function useRealHover(): () => boolean {
  const lastMoveRef = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    const onMove = (event: PointerEvent): void => {
      if (event.movementX !== 0 || event.movementY !== 0)
        lastMoveRef.current = performance.now();
    };
    // A press or a key is the person acting on something else (the × that closes a record): the pointer that rests on
    // it has not "moved to" whatever appears under it afterwards, however soon.
    const onAct = (): void => {
      lastMoveRef.current = Number.NEGATIVE_INFINITY;
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerdown', onAct, true);
    window.addEventListener('keydown', onAct, true);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerdown', onAct, true);
      window.removeEventListener('keydown', onAct, true);
    };
  }, []);
  return () => performance.now() - lastMoveRef.current <= HOVER_MOVE_WINDOW_MS;
}

export function UserMenu(): ReactElement {
  const pointerMovedJustNow = useRealHover();
  const {
    client,
    session,
    isPending: isLoading,
    refresh,
  } = useAuthentication();
  const identity = session?.user
    ? {
        id: session.user.id,
        fullName: session.user.name,
        email: session.user.email,
        avatar: session.user.image ?? undefined,
      }
    : null;
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  // Application change (tablet layout): on a phone the language and theme choices replace the menu's rows (a drill-in)
  // instead of opening a flyout over them. `null` is the menu itself.
  const isMobile = useIsMobile();
  const [panel, setPanel] = useState<'language' | 'theme' | null>(null);
  const { t } = useTranslation();
  const toaster = useToaster();
  const resolveError = useAuthenticationErrorResolver();
  const api = useApiClient();
  const appBase = useHref('/');
  const { open: openPersonalSettings } = usePersonalSettingsNavigation();
  const navigate = useNavigate();
  const { config, runtime } = useClientApplication();
  const hasPersonalSettings = runtime.routes.some(
    (route) => route.surface === 'personalSettings',
  );

  const name =
    identity?.fullName ||
    identity?.email ||
    t('account.fallback', { defaultValue: 'Account' });
  // One rule for the whole application: the last two words of the name.
  const initials = initialsOf(name);

  return (
    <DropdownMenu
      onOpenChange={(open, details) => {
        if (open && details.reason === 'trigger-hover') {
          if (!pointerMovedJustNow()) details.cancel();
          return;
        }
        if (!open) setPanel(null);
      }}
    >
      <DropdownMenuTrigger
        openOnHover
        delay={0}
        aria-label={t('account.openMenu', {
          defaultValue: 'Open account menu',
        })}
        // Application change: a 32px avatar at the right of the 48px header (docs/design/sidebar.md).
        className='flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background/60 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11'
      >
        {identity?.avatar ? (
          <img
            src={identity.avatar}
            alt=''
            className='size-full rounded-full object-cover'
          />
        ) : (
          <span className='grid size-full place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground'>
            {isLoading ? <UserRound className='size-4' /> : initials}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-64'>
        <div className='px-2 py-1.5'>
          <p className='truncate text-sm font-medium'>{name}</p>
          {identity?.email ? (
            <p className='truncate text-xs text-muted-foreground'>
              {identity.email}
            </p>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        {isMobile && panel ? (
          <>
            <DropdownMenuItem
              className='gap-2 font-medium'
              closeOnClick={false}
              onClick={() => setPanel(null)}
            >
              <ChevronLeft aria-hidden='true' className='size-4' />
              {panel === 'theme'
                ? t('appearance.title', { defaultValue: 'Theme' })
                : t('actions.language', { defaultValue: 'Language' })}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {panel === 'theme' ? (
              <ThemeSettings inline />
            ) : (
              <LanguageSwitcher inline />
            )}
          </>
        ) : (
          <>
            {/* Personal settings come first (template 2.0.0-beta.11); Language and Theme stay below as shortcuts to the
            same preferences. Nothing else (docs/design/cai-dat-gon.md, "Menu góc phải"): browser notifications are a
            page of Personal settings, "Việc của tôi" is a tab of the inbox, and the person's Excel history is the last
            row of a list's Excel button. */}
            {hasPersonalSettings && (
              <DropdownMenuItem
                className='gap-2'
                onClick={() => {
                  openPersonalSettings(
                    config.get('personalSettings.openMode') === 'dialog'
                      ? 'dialog'
                      : 'page',
                  );
                }}
              >
                <UserCog className='size-4' />
                {t('settings.personal.title')}
              </DropdownMenuItem>
            )}
            {/* Owner 2026-12-22: "Đổi mật khẩu" straight from the avatar, since its row in Kiểm tra bảo mật was hard to find.
            It opens that page with the dialog up (`?change=password`, client/pages/me/security.tsx), so the dialog keeps
            the page's knowledge of the other devices it signs out. */}
            {hasPersonalSettings && (
              <DropdownMenuItem
                className='gap-2'
                onClick={() => {
                  void navigate('/me/security?change=password');
                }}
              >
                <KeyRound className='size-4' />
                {t('personal.security.change')}
              </DropdownMenuItem>
            )}
            <LanguageSwitcher
              onOpen={isMobile ? () => setPanel('language') : undefined}
            />
            <ThemeSettings
              onOpen={isMobile ? () => setPanel('theme') : undefined}
            />
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={isLoggingOut}
              onClick={() => {
                void (async () => {
                  setIsLoggingOut(true);
                  try {
                    // What the person was told is approved goes to the server first, while still signed in (#295).
                    const left = await settlePendingDecisions();
                    if (left.length) {
                      toaster.show({
                        type: 'error',
                        title: t('inboxPage.decide.notSignedOut'),
                        description: paperList(left, (count) =>
                          t('inboxPage.decide.andMore', { count }),
                        ),
                        duration: 0,
                      });
                      return;
                    }
                    // Application change (Web Push): remove this browser's push subscription first, so a shared
                    // computer stops receiving the previous person's notifications. The plugin asks sign-out to stop
                    // when this fails.
                    if (session?.user) {
                      try {
                        await unsubscribePushDevice(
                          api,
                          appBase,
                          session.user.id,
                        );
                      } catch {
                        toaster.show({
                          type: 'error',
                          title: t('pushDevices.signOutFailed'),
                        });
                        return;
                      }
                    }
                    // Better Auth returns API failures as data rather than throwing.
                    const result = await client.signOut();
                    if (result.error) {
                      toaster.show({
                        type: 'error',
                        title:
                          resolveError(result.error)?.message ??
                          t('account.signOutFailed', {
                            defaultValue:
                              'Unable to sign out. Please try again.',
                          }),
                      });
                      return;
                    }
                    await refresh();
                  } catch (error) {
                    toaster.show({
                      type: 'error',
                      title:
                        resolveError(error)?.message ??
                        t('account.signOutFailed', {
                          defaultValue: 'Unable to sign out. Please try again.',
                        }),
                    });
                  } finally {
                    setIsLoggingOut(false);
                  }
                })();
              }}
              className='gap-2'
            >
              <LogOut className='size-4' />
              {isLoggingOut
                ? t('account.signingOut', { defaultValue: 'Signing out…' })
                : t('account.signOut', { defaultValue: 'Sign out' })}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

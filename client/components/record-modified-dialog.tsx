import { useEverOpen } from '#hooks/use-ever-open';
import { useTranslation } from '@nocobase/i18n/client';
import { slashed } from '#lib/day-text';
import { useSyncExternalStore, type ReactElement } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { modifiedStore, setModified } from '#lib/content-mark';

/** The hour, with the day when it is not today's. */
function clockOf(at: Date, language: string): string {
  return slashed(
    new Intl.DateTimeFormat(language, {
      hour: '2-digit',
      minute: '2-digit',
      ...(at.toDateString() === new Date().toDateString()
        ? {}
        : { day: '2-digit', month: '2-digit' }),
    }).format(at),
  );
}

/**
 * A save refused because somebody else saved first. The new version is loaded or the typing stays on screen to be copied
 * out; nothing here writes over the other person's work.
 */
export function RecordModifiedDialog(): ReactElement {
  const { t, i18n } = useTranslation();
  const found = useSyncExternalStore(
    modifiedStore.subscribe,
    modifiedStore.read,
  );
  const time = found?.at ? clockOf(new Date(found.at), i18n.language) : '';
  if (!useEverOpen(found !== undefined)) return <></>;
  return (
    <AlertDialog
      open={found !== undefined}
      onOpenChange={(open) => {
        if (!open) setModified(undefined);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('recordModified.title', {
              name: found?.by || t('recordModified.somebody'),
              time,
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              found?.typed
                ? 'recordModified.text'
                : 'recordModified.textUntyped',
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('recordModified.stay')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              // Loading anew drops what was typed, which the text has said: the leave guards are not to ask again.
              window.addEventListener(
                'beforeunload',
                (event) => event.stopImmediatePropagation(),
                { capture: true },
              );
              window.location.reload();
            }}
          >
            {t('recordModified.load')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

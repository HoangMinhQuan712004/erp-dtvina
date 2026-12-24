import type { Toaster, ToastOptions } from '@nocobase/app-client';
import { createElement, type ReactNode } from 'react';

import { ErrorCodeDescription } from '#components/error-code';
import { toast } from '#components/ui/toast';
import { modifiedStore } from '#lib/content-mark';

/**
 * The application's toaster, registered under `toasterToken` in `client/service-provider.ts`. Plugins and pages
 * report through `useToaster()`; this forwards what they report to the Base UI toast manager rendered by the
 * `Toaster` that `client/react-providers.ts` mounts. How a toast is presented is decided here, not at each call site,
 * so changing the toast UI changes this file and nothing that shows a toast.
 *
 * The manager reaches the `Toaster` once it has subscribed, in an effect that runs when the application first renders
 * and before any page does, since pages are lazy routes. A toast shown earlier than that, from a component mounted
 * together with the `Toaster`, would be dropped.
 */
export function createToaster(manager: typeof toast = toast): Toaster {
  return {
    show: (options: ToastOptions): string => {
      // The box "somebody else saved first" is on screen (`#components/record-modified-dialog`): the refused save is
      // not said a second time in a corner, whichever screen it came from.
      if (options.type === 'error' && modifiedStore.read()) return '';
      // Application change (docs/design/logging.md): a failed request shows its code, with a copy button, so a user
      // can quote it and support finds the request in the log, the trace and the audit trail. The button is a control,
      // so such a toast keeps the default priority (see isUrgent).
      const description =
        options.requestId && options.type === 'error'
          ? createElement(ErrorCodeDescription, {
              description: options.description,
              requestId: options.requestId,
            })
          : options.description;
      return manager.add({
        id: options.id,
        type: options.type,
        title: options.title,
        description,
        timeout: options.duration,
        priority: isUrgent({ ...options, description }) ? 'high' : 'low',
        actionProps: options.action
          ? { children: options.action.label, onClick: options.action.onClick }
          : undefined,
        onClose: options.onClose,
      });
    },
    // Base UI closes every toast when given no id; the contract closes one.
    close: (id: string): void => {
      if (id) manager.close(id);
    },
  };
}

/**
 * Base UI announces a high-priority toast at once, but hides the toast itself from assistive technology until the
 * toast viewport is focused, and repeats its title and description in a visually hidden alert. That suits an error
 * written as plain text. Every other error keeps the default priority: one with an action, or whose title or
 * description is an element rather than text, may hold a control — a technical details toggle, for one — which a
 * high priority would hide and duplicate.
 */
function isUrgent({ type, title, description, action }: ToastOptions): boolean {
  return (
    type === 'error' &&
    action === undefined &&
    isText(title) &&
    (description === undefined || isText(description))
  );
}

function isText(node: ReactNode): boolean {
  return typeof node === 'string' || typeof node === 'number';
}

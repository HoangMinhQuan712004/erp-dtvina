// The application's toast host: `ui/toast.tsx`'s `Toaster` with two markers on what it draws, which styles.css reads in
// place of `:has()` rules (perf-client4a, docs/design/perf-client.md section 12): `data-has-description` on the toast's
// content (the row aligns to the top when a description is shown) and `data-tone` on its icon (the icon's colors).
// `ui/toast.tsx` stays as the shadcn CLI writes it, so its `ToastList` is repeated here with the markers added; if the
// primitive's list changes on a CLI update, bring this one in line.
import { useTranslation } from '@nocobase/i18n/client';
import {
  CircleCheckIcon,
  InfoIcon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Toast as ToastPrimitive } from '@base-ui/react/toast';

import { BrandSpinner } from '#components/brand-spinner';
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  toast,
} from '#components/ui/toast';

function ToastIcon({
  type,
}: {
  type: string | undefined;
}): ReactElement | null {
  let icon: ReactNode = null;
  if (type === 'success') icon = <CircleCheckIcon aria-hidden='true' />;
  if (type === 'info') icon = <InfoIcon aria-hidden='true' />;
  if (type === 'warning') icon = <TriangleAlertIcon aria-hidden='true' />;
  if (type === 'error')
    icon = <OctagonXIcon className='text-destructive' aria-hidden='true' />;
  if (type === 'loading') icon = <BrandSpinner aria-hidden='true' />;
  if (!icon) return null;
  return (
    <span
      data-slot='toast-icon'
      data-tone={type}
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  );
}

function ToastList(): ReactElement[] {
  const { toasts } = ToastPrimitive.useToastManager();
  return toasts.map((toastItem) => (
    <Toast key={toastItem.id} toast={toastItem}>
      <ToastContent
        data-has-description={toastItem.description ? '' : undefined}
      >
        <ToastIcon type={toastItem.type} />
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <ToastTitle />
          <ToastDescription />
        </div>
        <ToastAction />
        <ToastClose />
      </ToastContent>
    </Toast>
  ));
}

export function AppToaster({
  children,
  toastManager = toast,
  ...props
}: ToastPrimitive.Provider.Props): ReactElement {
  const { t } = useTranslation();
  return (
    <ToastProvider toastManager={toastManager} {...props}>
      {children}
      <ToastPortal>
        {/* Base UI labels the viewport "Notifications" in English; the label follows the interface language. */}
        {/* Application change (docs/design/lam-lai-5-module.md): raised above a drawer's foot, so a notice never hides Huỷ / Lưu. */}
        <ToastViewport aria-label={t('toast.region')} className='bottom-44'>
          <ToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  );
}

import { resolveAssetUrl } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Check, ImageUp } from 'lucide-react';
import { useRef, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import {
  APP_LOGO,
  JOB_BUTTON,
  LOGO_TYPES,
  type Letterhead,
} from './letterhead-state.js';

export function AppLogoButton({
  form,
  className,
}: {
  readonly form: Letterhead;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const chosen = form.logo === 'app';
  return (
    <Button
      type='button'
      variant='outline'
      aria-pressed={chosen}
      className={cn(
        JOB_BUTTON,
        'gap-[9px] pr-[13px] pl-[10px]',
        chosen && 'border-primary ring-1 ring-primary',
        className,
      )}
      onClick={form.useAppLogo}
    >
      {chosen ? (
        <Check aria-hidden className='w-[28px]!' />
      ) : (
        <img
          src={resolveAssetUrl(APP_LOGO)}
          alt=''
          className='h-[17px] w-[28px] object-contain dark:rounded-sm dark:bg-white'
        />
      )}
      {t('settingsFront.jobs.letterHead.useLogo')}
    </Button>
  );
}

/** "Chọn ảnh khác": words where there is room, an icon where there is not. The picked picture shows in place of it. */
export function OtherImage({
  form,
  shape,
}: {
  readonly form: Letterhead;
  readonly shape: 'link' | 'icon' | 'button';
}): ReactElement {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const label = t('settingsFront.jobs.letterHead.otherImage');
  const picked = typeof form.logo === 'object' ? form.logo.url : undefined;
  const thumb = picked ? (
    <img src={picked} alt='' className='h-[17px] w-[28px] object-contain' />
  ) : null;
  return (
    <>
      <input
        ref={input}
        type='file'
        accept={LOGO_TYPES.join(',')}
        className='hidden'
        data-slot='letterhead-file'
        onChange={(event) => {
          form.pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <Button
        type='button'
        variant={shape === 'link' ? 'link' : 'outline'}
        aria-label={label}
        aria-pressed={picked !== undefined}
        className={cn(
          shape === 'link' &&
            'h-[36px] gap-[6px] px-0 text-[14px] font-semibold pointer-coarse:h-[44px]',
          shape === 'icon' && cn(JOB_BUTTON, 'w-[44px] px-0'),
          shape === 'button' && cn(JOB_BUTTON, 'w-full'),
          picked && shape !== 'link' && 'border-primary ring-1 ring-primary',
        )}
        onClick={() => input.current?.click()}
      >
        {shape === 'icon' ? (
          (thumb ?? <ImageUp aria-hidden className='size-[20px]' />)
        ) : (
          <>
            {thumb}
            {label}
          </>
        )}
      </Button>
    </>
  );
}

export function PhoneInput({
  form,
  className,
}: {
  readonly form: Letterhead;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Input
      type='tel'
      name='phoneNo'
      form={form.formId}
      autoComplete='tel'
      maxLength={140}
      aria-label={t('settingsFront.jobs.letterHead.phone')}
      placeholder={t('settingsFront.jobs.letterHead.phone')}
      value={form.phone}
      className={cn(
        'h-[36px] rounded-[9px] bg-card px-[12px] pointer-coarse:h-[44px]',
        className,
      )}
      onChange={(event) => form.typePhone(event.target.value)}
    />
  );
}

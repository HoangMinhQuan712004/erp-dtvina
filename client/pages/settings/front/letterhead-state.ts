import { resolveAssetUrl, useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useRef, useState, type FormEvent } from 'react';

import { refreshBrand } from '#lib/brand-theme';

/** The same limits as the company page (`accounting/company-rows.tsx`). */
export const LOGO_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
];
const LOGO_MAX_BYTES = 300 * 1024;
/** The app's own logo is far larger than a printed head needs; it is drawn down to this many points a side. */
const APP_LOGO_SIDE = 400;

export const APP_LOGO = '/assets/logo-mark.png';

const dataUrl = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('read'));
    reader.readAsDataURL(file);
  });

/** The app's logo as the data URL the company record keeps. */
export async function appLogoData(): Promise<string> {
  const response = await fetch(resolveAssetUrl(APP_LOGO));
  if (!response.ok) throw new Error(`logo ${response.status}`);
  const blob = await response.blob();
  if (blob.size <= LOGO_MAX_BYTES) return dataUrl(blob);
  const image = await createImageBitmap(blob);
  const scale = APP_LOGO_SIDE / Math.max(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

export interface Letterhead {
  readonly formId: string;
  readonly logo: 'app' | { readonly url: string } | undefined;
  readonly phone: string;
  readonly problem?: string;
  readonly saving: boolean;
  readonly useAppLogo: () => void;
  readonly pick: (file: File | undefined) => void;
  readonly typePhone: (value: string) => void;
  readonly save: (event: FormEvent) => void;
}

/** "Đầu phiếu in" filled in on its own row: a logo, a telephone number, "Lưu". */
export function useLetterhead(onSaved: () => void): Letterhead {
  const { t } = useTranslation();
  const api = useApiClient();
  const formId = useId();
  const [logo, setLogo] = useState<Letterhead['logo']>();
  const [phone, setPhone] = useState('');
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const pick = (file: File | undefined): void => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      setProblem(t('settingsFront.jobs.letterHead.badType'));
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setProblem(t('settingsFront.jobs.letterHead.tooBig'));
      return;
    }
    setProblem(undefined);
    void dataUrl(file).then((url) => setLogo({ url }));
  };
  const save = (event: FormEvent): void => {
    event.preventDefault();
    if (busy.current) return;
    const number = phone.trim();
    if (!logo && !number) {
      setProblem(t('settingsFront.jobs.letterHead.empty'));
      return;
    }
    busy.current = true;
    setSaving(true);
    setProblem(undefined);
    void (async () => {
      try {
        const companyLogo =
          logo === 'app' ? await appLogoData() : (logo?.url ?? undefined);
        await api.request({
          path: 'accounting/company',
          method: 'PUT',
          json: {
            ...(companyLogo ? { companyLogo } : {}),
            ...(number ? { phoneNo: number } : {}),
          },
        });
        setLogo(undefined);
        setPhone('');
        await refreshBrand();
        onSaved();
      } catch {
        setProblem(t('settingsFront.jobs.letterHead.failed'));
      } finally {
        busy.current = false;
        setSaving(false);
      }
    })();
  };
  return {
    formId,
    logo,
    phone,
    problem,
    saving,
    useAppLogo: () => {
      setProblem(undefined);
      setLogo('app');
    },
    pick,
    typePhone: setPhone,
    save,
  };
}

export const JOB_BUTTON =
  'h-9 rounded-[9px] font-semibold text-primary pointer-coarse:h-11';

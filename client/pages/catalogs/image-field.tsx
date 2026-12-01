import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';

/** The biggest image kept in a row (about 300 KB as an image, a third more as the data URL), as the company's logo. */
export const IMAGE_MAX_BYTES = 300 * 1024;

/**
 * A small image kept in the record as a data URL (ERPNext's Attach Image on a letter head): "Chọn ảnh" opens the file box, the picture
 * shows beside it, "Bỏ ảnh" empties the box. A file that is not an image, or is over 300 KB, is refused where the person is looking.
 */
export function ImageField({
  id,
  label,
  value,
  onChange,
  describedBy,
  disabled,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly describedBy?: string;
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  const change = (file: File | undefined): void => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/u.test(file.type)) {
      setProblem(t('catalogForm.image.notImage'));
      return;
    }
    if (file.size > IMAGE_MAX_BYTES) {
      setProblem(t('catalogForm.image.tooBig'));
      return;
    }
    setProblem(undefined);
    const reader = new FileReader();
    reader.onload = () =>
      onChange(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  };
  return (
    <div className='flex flex-wrap items-center gap-3'>
      {value ? (
        <img
          data-slot='catalog-image'
          src={value}
          alt={label}
          className='h-14 max-w-40 rounded-md border border-border bg-background object-contain p-1'
        />
      ) : (
        <span className='text-sm text-muted-foreground'>
          {t('catalogForm.image.none')}
        </span>
      )}
      <input
        ref={inputRef}
        id={id}
        type='file'
        accept='image/png,image/jpeg,image/webp,image/gif'
        className='sr-only'
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => {
          change(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <Button
        type='button'
        variant='outline'
        className='pointer-coarse:min-h-11'
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {t(value ? 'catalogForm.image.change' : 'catalogForm.image.pick')}
      </Button>
      {value ? (
        <Button
          type='button'
          variant='ghost'
          className='pointer-coarse:min-h-11'
          disabled={disabled}
          onClick={() => onChange('')}
        >
          {t('catalogForm.image.remove')}
        </Button>
      ) : null}
      {problem ? (
        <p role='alert' className='w-full text-sm text-destructive'>
          {problem}
        </p>
      ) : null}
    </div>
  );
}

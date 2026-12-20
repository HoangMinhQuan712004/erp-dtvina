import { useTranslation } from '@nocobase/i18n/client';
import { ImageIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';

import { pickProblem, shrinkPicture } from '../../me/profile-model.js';

interface Props {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** Absent when the card is only read. */
  readonly onChange?: (next: string) => void;
}

/**
 * The picture of a card (ERPNext `image`): a file the person picks is scaled in the browser to a small JPEG and kept on the card as a
 * data URL, like the company logo, so it needs no file storage. The server checks the format and the size again.
 */
export function AssetImageField({ id, label, value, onChange }: Props): ReactElement {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');

  const pick = async (file: File | undefined): Promise<void> => {
    if (!file || !onChange) return;
    const refused = pickProblem(file);
    if (refused) {
      setProblem(t(`assetsOwn.image.${refused}`));
      return;
    }
    try {
      onChange(await shrinkPicture(file));
      setProblem('');
    } catch {
      setProblem(t('assetsOwn.image.unreadable'));
    }
  };

  return (
    <div data-slot='asset-image' className='flex min-w-0 items-center gap-3'>
      {value ? (
        <img
          src={value}
          alt={label}
          className='size-20 shrink-0 rounded-md border object-cover'
        />
      ) : (
        <span
          aria-hidden
          className='flex size-20 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground'
        >
          <ImageIcon className='size-6' />
        </span>
      )}
      {onChange ? (
        <div className='grid min-w-0 gap-1'>
          <div className='flex flex-wrap gap-2'>
            <input
              ref={inputRef}
              id={id}
              type='file'
              accept='image/png,image/jpeg,image/webp'
              className='sr-only'
              onChange={(event) => {
                void pick(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => inputRef.current?.click()}
            >
              <UploadIcon aria-hidden />
              {value ? t('assetsOwn.image.change') : t('assetsOwn.image.choose')}
            </Button>
            {value ? (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                onClick={() => onChange('')}
              >
                <Trash2Icon aria-hidden />
                {t('assetsOwn.image.remove')}
              </Button>
            ) : null}
          </div>
          {problem ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

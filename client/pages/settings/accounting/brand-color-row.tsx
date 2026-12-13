import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { SettingRow } from '#components/settings-form';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import {
  deriveBrandPalette,
  dominantColors,
  normalizeHex,
  suggestionColor,
} from '../../../lib/brand-color.js';
import { companyLabel, keyExists } from './row-text.js';
import { asText, type useAccountingForm } from './use-form.js';

type Form = ReturnType<typeof useAccountingForm>;

const SAMPLE = 64;

/** 3 to 5 main colours of a logo, read from a small canvas; empty for a black, grey or white logo or when it cannot be read. */
async function colorsOfLogo(src: string): Promise<string[]> {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    return [];
  }
  const scale = Math.min(
    1,
    SAMPLE / Math.max(image.naturalWidth, image.naturalHeight, 1),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return [...new Set(dominantColors(data).map(suggestionColor))];
}

/**
 * "Màu thương hiệu" (owner, 2026-12-13): colours taken from the logo to pick from, a box for the code, a preview of a
 * button and a tag in it, and the notice when a colour had to be darkened to stay readable. A newly chosen logo fills the
 * first suggestion by itself while the colour is still empty; the person can change it.
 */
export function BrandColorRow({
  form,
  hint,
}: {
  readonly form: Form;
  readonly hint?: string;
}): ReactElement {
  const { t } = useTranslation();
  const label = companyLabel(t, keyExists(t), 'brandColor');
  const logo = asText(form.value('companyLogo'));
  const saved = asText(form.current?.companyLogo);
  const value = asText(form.value('brandColor')).trim();
  const [found, setFound] = useState<{ logo: string; colors: string[] }>({
    logo: '',
    colors: [],
  });
  const suggested = logo && found.logo === logo ? found.colors : [];
  const [typed, setTyped] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (!logo) return;
    void colorsOfLogo(logo).then((colors) => {
      if (!alive) return;
      setFound({ logo, colors });
      // A logo just chosen proposes its main colour while nothing is set.
      if (
        logo !== saved &&
        colors[0] &&
        !asText(form.value('brandColor')).trim()
      )
        form.set('brandColor', colors[0]);
    });
    return () => {
      alive = false;
    };
    // The form object changes on every keystroke; the logo is what this reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logo]);

  const shown = typed ?? value;
  const normal = normalizeHex(value);
  const palette = useMemo(() => deriveBrandPalette(normal), [normal]);
  const invalid = shown !== '' && normalizeHex(shown) === null;
  const dark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');
  const scheme = palette ? (dark ? palette.dark : palette.light) : null;
  const previewStyle = scheme
    ? ({
        '--primary': scheme.primary,
        '--primary-foreground': scheme.primaryForeground,
        '--primary-hover': scheme.primaryHover,
        '--primary-soft': scheme.primarySoft,
        '--ring': scheme.ring,
      } as CSSProperties)
    : undefined;

  const pick = (hex: string): void => {
    setTyped(null);
    form.set('brandColor', hex);
  };

  return (
    <SettingRow
      id='brandColor'
      controlId='company-brandColor'
      label={label}
      hint={hint}
      changed={form.changed('brandColor')}
      previous={
        asText(form.current?.brandColor) || t('accounting.company.brandUnset')
      }
      error={
        invalid
          ? t('accounting.company.brandInvalid')
          : form.error('brandColor')
      }
      control={
        <div className='flex min-w-0 flex-col gap-3'>
          {form.canUpdate ? (
            <>
              <div className='flex flex-wrap items-center gap-2'>
                {suggested.length ? (
                  <>
                    <span className='text-12 text-muted-foreground'>
                      {t('accounting.company.brandSuggest')}
                    </span>
                    {suggested.map((hex) => (
                      <button
                        key={hex}
                        type='button'
                        aria-label={hex}
                        aria-pressed={normal === hex}
                        title={hex}
                        onClick={() => pick(hex)}
                        style={{ '--swatch': hex } as CSSProperties}
                        className={cn(
                          'size-8 rounded-md border border-border bg-(--swatch) pointer-coarse:size-11',
                          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                          normal === hex &&
                            'ring-2 ring-ring ring-offset-2 ring-offset-background',
                        )}
                      />
                    ))}
                  </>
                ) : logo ? (
                  <span className='text-12 text-muted-foreground'>
                    {t('accounting.company.brandNone')}
                  </span>
                ) : null}
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                <Input
                  id='company-brandColor'
                  value={shown}
                  placeholder='#6d28d9'
                  aria-label={t('accounting.company.brandCode')}
                  aria-invalid={invalid || undefined}
                  maxLength={7}
                  spellCheck={false}
                  autoComplete='off'
                  className='w-32 font-mono pointer-coarse:min-h-11'
                  onChange={(event) => {
                    const next = event.target.value.trim();
                    setTyped(next);
                    const ok = normalizeHex(next);
                    if (ok) form.set('brandColor', ok);
                    else if (next === '') form.set('brandColor', '');
                  }}
                  onBlur={() => setTyped(null)}
                />
                {value ? (
                  <Button
                    type='button'
                    variant='ghost'
                    className='pointer-coarse:min-h-11'
                    onClick={() => pick('')}
                  >
                    {t('accounting.company.brandReset')}
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <span className='font-mono text-13'>
              {value || t('accounting.company.brandUnset')}
            </span>
          )}
          {palette ? (
            <div
              data-slot='brand-preview'
              style={previewStyle}
              className='flex flex-wrap items-center gap-3 rounded-md border border-border bg-card p-3'
            >
              <span className='text-12 text-muted-foreground'>
                {t('accounting.company.brandPreview')}
              </span>
              <span className='inline-flex h-8 items-center rounded-md bg-primary px-4 text-13 font-medium text-primary-foreground hover:bg-primary-hover'>
                {t('accounting.company.brandButton')}
              </span>
              <span className='inline-flex h-6 items-center rounded-full bg-primary-soft px-2.5 text-12 font-medium text-primary'>
                {t('accounting.company.brandChip')}
              </span>
            </div>
          ) : null}
          {palette?.adjusted ? (
            <p role='status' className='text-12 text-muted-foreground'>
              {t('accounting.company.brandAdjusted', {
                to: palette.adjusted.to,
                ratio: palette.adjusted.ratioAfter.toFixed(1),
              })}
            </p>
          ) : null}
        </div>
      }
    />
  );
}

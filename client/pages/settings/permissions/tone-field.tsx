import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  IDENTITY_TONES,
  TONE_CLASSES,
  toneOf,
  type IdentityTone,
} from '#components/tone';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from '#lib/utils';

/**
 * The colour of a role (visual-language.md step 5): "Tự động" (the tone hashed from the key, shown as its swatch) or one
 * of the ten identity tones, each a swatch beside its name so the name carries the meaning. Same list and names as the
 * unit form's picker.
 */
export function RoleToneField({
  id,
  roleKey,
  value,
  disabled,
  onChange,
}: {
  readonly id: string;
  /** The key the automatic tone is hashed from; empty while a new role has none yet. */
  readonly roleKey: string;
  readonly value: IdentityTone | null;
  readonly disabled?: boolean;
  readonly onChange: (tone: IdentityTone | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex flex-col gap-1.5'>
      <Label htmlFor={id}>{t('permissionAdmin.role.dialog.tone')}</Label>
      <Select
        items={[
          { value: 'auto', label: t('permissionAdmin.role.dialog.toneAuto') },
          ...IDENTITY_TONES.map((tone) => ({
            value: tone,
            label: t(`org.form.tones.${tone}`),
          })),
        ]}
        value={value ?? 'auto'}
        disabled={disabled}
        onValueChange={(next) =>
          onChange(
            IDENTITY_TONES.includes(next as IdentityTone)
              ? (next as IdentityTone)
              : null,
          )
        }
      >
        <SelectTrigger id={id} className='w-full'>
          {/* The chosen colour shows as its swatch beside its name, as in the list. */}
          <SelectValue className='items-center gap-1.5'>
            {(current: string | null) => {
              const picked = IDENTITY_TONES.includes(current as IdentityTone)
                ? (current as IdentityTone)
                : null;
              return (
                <>
                  <ToneSwatch tone={picked ?? toneOf(roleKey || '-')} />
                  {picked
                    ? t(`org.form.tones.${picked}`)
                    : t('permissionAdmin.role.dialog.toneAuto')}
                </>
              );
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value='auto'>
            <ToneSwatch tone={toneOf(roleKey || '-')} />
            {t('permissionAdmin.role.dialog.toneAuto')}
          </SelectItem>
          {IDENTITY_TONES.map((tone) => (
            <SelectItem key={tone} value={tone}>
              <ToneSwatch tone={tone} />
              {t(`org.form.tones.${tone}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className='text-xs text-muted-foreground'>
        {t('permissionAdmin.role.dialog.toneHint')}
      </p>
    </div>
  );
}

/** A small square of a tone beside its name. */
function ToneSwatch({ tone }: { readonly tone: IdentityTone }): ReactElement {
  return (
    <span
      aria-hidden
      className={cn('size-3.5 shrink-0 rounded-sm', TONE_CLASSES[tone].strong)}
    />
  );
}

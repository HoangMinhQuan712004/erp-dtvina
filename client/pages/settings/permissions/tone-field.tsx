import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import {
  IDENTITY_TONES,
  TONE_CLASSES,
  toneOf,
  type IdentityTone,
} from '#components/tone';
import { Label } from '#components/ui/label';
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
      <ChoiceCombobox
        id={id}
        label={t('permissionAdmin.role.dialog.tone')}
        value={value || 'auto'}
        options={[
          {
            value: 'auto',
            label: t('permissionAdmin.role.dialog.toneAuto'),
            icon: <ToneSwatch tone={toneOf(roleKey || '-')} />,
          },
          ...IDENTITY_TONES.map((tone) => ({
            value: tone,
            label: t(`org.form.tones.${tone}`),
            icon: <ToneSwatch tone={tone} />,
          })),
        ]}
        disabled={disabled}
        onChange={(next) =>
          onChange(
            IDENTITY_TONES.includes(next as IdentityTone)
              ? (next as IdentityTone)
              : null,
          )
        }
      />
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

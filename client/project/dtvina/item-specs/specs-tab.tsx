import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Calculator } from 'lucide-react';
import { useState, type FormEvent, type ReactElement } from 'react';
import { Link } from 'react-router';

import { FormField } from '#components/overlay';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import { textOf } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';

const WORDS = [
  'drawing',
  'revision',
  'material',
  'tolerance',
  'roughness',
  'hardness',
  'surface',
] as const;

type Specs = Readonly<Record<(typeof WORDS)[number], string | null>> & {
  readonly measure: number | null;
  readonly editable: boolean;
};

/** What the drawing says of a product. Saved by itself, apart from the fields of the item. */
export function ItemSpecsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = textOf(page.bundle.record.id);
  const path = `dtv/itemSpecs/${encodeURIComponent(id)}`;
  const { data, error } = useListData<{ data: Specs }>(path, {
    scopes: [path],
  });
  const canCost = useDocumentCan('dtvCosting', 'create').can;
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [saving, setSaving] = useState(false);
  const specs = data?.data;
  if (error && !specs)
    return (
      <p role='alert' className='text-sm text-destructive'>
        {t('dtvItemSpecs.loadFailed')}
      </p>
    );
  if (!specs) return <Skeleton className='h-40 w-full' />;

  const valueOf = (name: (typeof WORDS)[number] | 'measure'): string =>
    typed[name] ?? textOf(specs[name]);
  const set = (name: string, value: string): void =>
    setTyped((held) => ({ ...held, [name]: value }));
  const dirty = [...WORDS, 'measure' as const].some(
    (name) => valueOf(name) !== textOf(specs[name]),
  );
  const measure = valueOf('measure');
  const wrong = measure !== '' && !(Number(measure) >= 0);

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (saving || wrong || !dirty) return;
    setSaving(true);
    try {
      const { data: saved } = await api.request<{
        data: Omit<Specs, 'editable'>;
      }>({
        path,
        method: 'PUT',
        json: {
          ...Object.fromEntries(
            WORDS.map((name) => [name, valueOf(name).trim() || null]),
          ),
          measure: measure === '' ? null : Number(measure),
        },
      });
      // What was typed goes with what the server kept of it, in one draw.
      announceDataChange({
        scopes: [path],
        results: { [path]: { data: { ...saved, editable: true } } },
      });
      setTyped({});
      toaster.show({ type: 'success', title: t('dtvItemSpecs.saved') });
    } catch {
      toaster.show({ type: 'error', title: t('dtvItemSpecs.saveFailed') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className='@container flex flex-col gap-4'
      data-slot='dtv-item-specs'
    >
      <div className='grid grid-cols-1 gap-4 @min-[30rem]:grid-cols-2'>
        {WORDS.map((name) => (
          <FormField
            key={name}
            id={`dtv-specs-${name}`}
            label={t(`dtvItemSpecs.fields.${name}`)}
          >
            <Input
              id={`dtv-specs-${name}`}
              value={valueOf(name)}
              maxLength={140}
              readOnly={!specs.editable || saving}
              onChange={(event) => set(name, event.target.value)}
            />
          </FormField>
        ))}
        <FormField
          id='dtv-specs-measure'
          label={t('dtvItemSpecs.fields.measure')}
          hint={t('dtvItemSpecs.measureHint')}
        >
          <NumberCell
            id='dtv-specs-measure'
            label={t('dtvItemSpecs.fields.measure')}
            unit='number'
            value={measure}
            invalid={wrong}
            readOnly={!specs.editable || saving}
            onChange={(value) => set('measure', value)}
          />
        </FormField>
      </div>
      <div className='flex flex-wrap gap-2'>
        {specs.editable ? (
          <Button type='submit' disabled={!dirty || saving || wrong}>
            {t('dtvItemSpecs.save')}
          </Button>
        ) : null}
        {canCost ? (
          <Button
            variant='outline'
            nativeButton={false}
            render={
              <Link to={`/sales/costings/new?item=${encodeURIComponent(id)}`} />
            }
          >
            <Calculator aria-hidden />
            {t('dtvItemSpecs.cost')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

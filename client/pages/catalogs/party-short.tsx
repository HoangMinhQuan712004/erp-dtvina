import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Phone, TriangleAlert } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { DocKindPicker } from '#components/document-form';
import type { DescribedField } from '#components/document-list';

import { CatalogFields, type CatalogFieldsProps } from './fields.js';
import { afterSet } from './form-derive.js';
import { formFields, type CatalogDraft } from './form-model.js';
import { Card, ChipField, CodeField } from './item-short.js';
import { fieldId } from './noun.js';

/**
 * The short form of a party, a supplier or a customer (`fullEntry` off; chủ dự án 2026-12-22,
 * storage/ui-workflow/qt-bo-o/mau-nha-cung-cap, mau-khach-hang): who it is on the left, who to ring on the right, the group
 * as buttons. It writes the same draft as `CatalogFields`, and every field or line table it has no place for is drawn by
 * `CatalogFields` under the left part, so nothing a project switches on can go missing.
 */

/** A box drawn alone fills its place: the four-part grid of the full form would give it a quarter. */
const WHOLE = '[&_[data-slot=catalog-grid]>*]:col-span-full!';

export interface PartyShortSpec {
  readonly owner: 'supplier' | 'customer';
  readonly kindField: string;
  readonly groupField: 'supplierGroup' | 'customerGroup';
  readonly detailsField: string;
  readonly contact: readonly string[];
  /** The API that lists the other records carrying a tax code. */
  readonly taxMatchesPath: string;
  /** The height the notes box starts at: tall enough for the left column to match the right one. */
  readonly notesClass: string;
  /** The colour of "Đã có: …", where a mock gives it the warning colour. */
  readonly reminderClass?: string;
}

export interface PartyShortFormProps extends Omit<
  CatalogFieldsProps,
  'onChange' | 'linesOnly' | 'linesExcept' | 'only'
> {
  readonly onChange: (draft: CatalogDraft) => void;
  /** The add dialog: the type stands in its head, and the columns reach its edges. */
  readonly kindInHead?: boolean;
}

export function PartyShortForm({
  spec,
  extraCard,
  placedLines = [],
  ...props
}: PartyShortFormProps & {
  readonly spec: PartyShortSpec;
  /** A card under "Liên hệ". */
  readonly extraCard?: ReactNode;
  /** Line tables the extra card draws itself. */
  readonly placedLines?: readonly string[];
}): ReactElement {
  const { kindInHead, ...given } = props;
  const {
    config,
    description,
    draft,
    onChange,
    problems = {},
    refs,
    mode,
    idPrefix,
    autoFocus,
    recordId,
  } = given;
  const { t } = useTranslation();
  const byName = new Map(
    formFields(description).map((field) => [field.name, field]),
  );
  const values = draft.values;
  const set = (name: string, value: string): void =>
    onChange(
      afterSet(
        config,
        { ...draft, values: { ...values, [name]: value } },
        name,
        { creating: mode === 'create' },
      ),
    );
  const common = { ...given, autoFocus: undefined };
  const one = (name: string): ReactElement | null =>
    byName.has(name) ? (
      <div className={cn('min-w-0', WHOLE)}>
        <CatalogFields {...common} only={[name]} />
      </div>
    ) : null;
  const placed = [
    'name',
    spec.kindField,
    'taxId',
    'idNumber',
    'code',
    spec.groupField,
    spec.detailsField,
    ...spec.contact,
  ];
  const lines = description.lines.filter(
    (line) => !placedLines.includes(line.key),
  );
  const rest = [...byName.keys()].filter((name) => !placed.includes(name));
  const group = byName.get(spec.groupField);
  const contact = spec.contact.filter((name) => byName.has(name));

  return (
    <div data-slot={`${spec.owner}-short`} className='@container/item min-w-0'>
      <div
        className={cn(
          'grid min-w-0 @min-[52rem]/item:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]',
          !kindInHead && 'gap-4',
        )}
      >
        <div
          className={cn(
            '@container/overlay grid min-w-0 content-start gap-4',
            kindInHead && 'px-4 py-4 sm:px-6',
          )}
        >
          {kindInHead || !byName.has(spec.kindField) ? null : (
            <PartyKindPicker
              field={byName.get(spec.kindField)!}
              value={values[spec.kindField] ?? ''}
              onChange={(next) => set(spec.kindField, next)}
            />
          )}
          <div className={cn('[&_input]:h-11 [&_input]:text-base', WHOLE)}>
            <CatalogFields {...common} only={['name']} autoFocus={autoFocus} />
          </div>
          <div className='grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] items-start gap-3'>
            {byName.has('taxId') ? (
              <div className='grid min-w-0 gap-1'>
                {one('taxId')}
                <TaxReminder
                  path={spec.taxMatchesPath}
                  taxId={values.taxId ?? ''}
                  recordId={recordId}
                  className={spec.reminderClass}
                />
              </div>
            ) : null}
            {values[spec.kindField] === 'individual' && byName.has('idNumber')
              ? one('idNumber')
              : null}
            {/* The box already says "Tự cấp khi lưu": no sentence under it (chủ dự án 2026-12-22). */}
            <div className={cn('min-w-0', WHOLE)}>
              <CodeField
                common={{ ...common, notes: { ...common.notes, code: '' } }}
                config={config}
                idPrefix={idPrefix}
              />
            </div>
          </div>
          {group ? (
            <ChipField
              owner={spec.owner}
              clearable={!group.required}
              field={group}
              target={spec.groupField}
              id={fieldId(idPrefix, spec.groupField)}
              value={values[spec.groupField] ?? ''}
              refName={
                refs?.[spec.groupField]?.[values[spec.groupField] ?? '']?.name
              }
              limit={3}
              error={problems[spec.groupField]}
              onChange={(next) => set(spec.groupField, next)}
            />
          ) : null}
          {byName.has(spec.detailsField) ? (
            <div className={spec.notesClass}>{one(spec.detailsField)}</div>
          ) : null}
          {rest.length ? <CatalogFields {...common} only={rest} /> : null}
          {lines.length ? (
            <CatalogFields
              {...common}
              linesOnly={lines.map((line) => line.key)}
            />
          ) : null}
        </div>
        {contact.length || extraCard ? (
          <div
            className={cn(
              'grid min-w-0 bg-muted/40',
              kindInHead
                ? 'border-t p-4 sm:px-5 @min-[52rem]/item:border-t-0 @min-[52rem]/item:border-l'
                : 'rounded-xl p-3',
            )}
          >
            <div className='grid min-w-0 content-start gap-3'>
              {contact.length ? (
                <Card icon={Phone} title={t('muaForm.contact')}>
                  <div className='@container/overlay grid min-w-0 gap-3'>
                    {contact.map((name) => (
                      <div key={name} className='min-w-0'>
                        {one(name)}
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}
              {extraCard}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function PartyKindPicker({
  field,
  value,
  onChange,
}: {
  readonly field: DescribedField;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    // Three kinds do not fit beside the title on a phone: they take their own row.
    <div className='min-w-0 max-sm:basis-full'>
      <DocKindPicker
        label={t(field.title)}
        value={value}
        options={(field.options ?? []).map((option) => ({
          value: option.value,
          label: t(option.title),
        }))}
        onChange={onChange}
      />
    </div>
  );
}

/** "Đã có: <tên>" under the tax code, asked once the typing has paused. It only reminds: the save stays allowed. */
function TaxReminder({
  path,
  taxId,
  recordId,
  className,
}: {
  readonly path: string;
  readonly className?: string;
  readonly taxId: string;
  readonly recordId?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const [found, setFound] = useState<{ taxId: string; names: string }>();
  const wanted = taxId.trim();
  useEffect(() => {
    // Shorter than this is still being typed, not a tax code.
    if (wanted.length < 8) return;
    let live = true;
    const timer = setTimeout(() => {
      void api
        .request<{ data: { id: string; name: string }[] }>({
          path,
          query: {
            taxId: wanted,
            ...(recordId ? { exclude: recordId } : {}),
          },
        })
        .then(({ data }) => {
          if (live)
            setFound({
              taxId: wanted,
              names: data.map((item) => item.name).join(', '),
            });
        })
        .catch(() => undefined);
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, path, wanted, recordId]);
  const names = found && found.taxId === wanted ? found.names : '';
  return (
    <p
      aria-live='polite'
      data-slot='tax-reminder'
      className={cn(
        'flex items-start gap-1.5 text-13 text-muted-foreground',
        !names && 'sr-only',
        className,
      )}
    >
      {names ? (
        <>
          <TriangleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
          <span>{t('muaForm.taxExists', { name: names })}</span>
        </>
      ) : null}
    </p>
  );
}

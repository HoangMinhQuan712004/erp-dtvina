/**
 * The fields of "Thêm tài sản" (mau-the-tai-san.png), and a draft card's drawer opens the same ones: the name, the place,
 * the day it is ready, who keeps it, the serial number, and the picture beside them.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ImageIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import {
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';

import { DatePicker } from '#components/date-picker';
import { cn } from 'cn';
import { useFeatureOff } from '#lib/features';
import { useSubmitStep } from '#components/approval/submit-actions';
import { DocBar, DocField } from '#components/document-form';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import { pickProblem, shrinkPicture } from '../../me/profile-model.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { DocControl } from '../payments/doc-control.js';
import { ASSET_KEY } from './model.js';
import { PersonCell, UnitCell } from './people.js';
import { ReceiptLink } from './receipt-link.js';

export function ShortAssetForm({
  description,
  values,
  set,
  problems,
  failure,
  nameRef,
  onKeyDown,
  idPrefix,
  refs,
  people,
  units,
  pictureFirst = false,
}: {
  /** A saved draft stands as the card's view does: the picture at the left, over the fields on a phone. */
  readonly pictureFirst?: boolean;
  readonly description: DocumentTypeDescription;
  readonly values: Readonly<Record<string, string>>;
  readonly set: (name: string, value: string) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly failure?: string;
  readonly nameRef?: RefObject<HTMLInputElement | null>;
  readonly onKeyDown?: (event: KeyboardEvent) => void;
  readonly idPrefix: string;
  readonly refs?: CatalogRefs;
  readonly people?: Readonly<Record<string, string>>;
  readonly units?: Readonly<Record<string, string>>;
}): ReactElement {
  const { t } = useTranslation();
  const [dropped, setDropped] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const field = (name: string) =>
    description.fields.find((item) => item.name === name);
  const label = (name: string): string => {
    const found = field(name);
    return found ? t(found.title) : name;
  };
  const location = field('location');
  const takeFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const refused = pickProblem(file);
    if (refused) return setDropped(t(`assetsOwn.image.${refused}`));
    try {
      set('image', await shrinkPicture(file));
      setDropped('');
    } catch {
      setDropped(t('assetsOwn.image.unreadable'));
    }
  };
  const cell = (name: string, node: ReactNode, required = false): ReactNode =>
    field(name) ? (
      <DocField
        name={name}
        label={label(name)}
        required={required}
        error={problems[name]}
        htmlFor={`${idPrefix}-${name}`}
      >
        {node}
      </DocField>
    ) : null;

  return (
    <div
      onKeyDown={onKeyDown}
      data-slot='asset-short-form'
      className={cn(
        'grid content-start gap-5',
        pictureFirst
          ? 'sm:grid-cols-[18rem_minmax(0,1fr)]'
          : 'sm:grid-cols-[minmax(0,1fr)_18rem]',
      )}
    >
      <div className='grid min-w-0 content-start gap-4'>
        {failure ? (
          <Alert variant='destructive'>
            <AlertTitle>{failure}</AlertTitle>
          </Alert>
        ) : null}
        {cell(
          'assetName',
          <Input
            ref={nameRef}
            id={`${idPrefix}-assetName`}
            value={values.assetName ?? ''}
            aria-invalid={Boolean(problems.assetName) || undefined}
            className='h-11 text-base'
            onChange={(event) => set('assetName', event.target.value)}
          />,
          true,
        )}
        <div className='grid min-w-0 gap-4 sm:grid-cols-2'>
          {location
            ? cell(
                'location',
                <DocControl
                  docType={ASSET_KEY}
                  field={location}
                  id={`${idPrefix}-location`}
                  label={label('location')}
                  value={values.location ?? ''}
                  onChange={(next) => set('location', next)}
                  head={values}
                  refs={refs}
                  invalid={Boolean(problems.location)}
                  clearable={false}
                  className='w-full min-w-0'
                />,
                true,
              )
            : null}
          {cell(
            'availableForUseDate',
            <DatePicker
              id={`${idPrefix}-availableForUseDate`}
              label={label('availableForUseDate')}
              value={values.availableForUseDate ?? ''}
              onChange={(next) => set('availableForUseDate', next)}
              clearable={false}
              className='w-full'
            />,
            true,
          )}
          {cell(
            'custodian',
            <PersonCell
              source='documents/asset/options/custodian'
              id={`${idPrefix}-custodian`}
              label={label('custodian')}
              value={values.custodian ?? ''}
              names={people}
              onChange={(next) => set('custodian', next)}
            />,
          )}
          {cell(
            'department',
            <UnitCell
              id={`${idPrefix}-department`}
              label={label('department')}
              value={values.department ?? ''}
              names={units}
              onChange={(next) => set('department', next)}
            />,
          )}
        </div>
        {cell(
          'serialNumber',
          <Input
            id={`${idPrefix}-serialNumber`}
            value={values.serialNumber ?? ''}
            onChange={(event) => set('serialNumber', event.target.value)}
            className='pointer-coarse:h-11'
          />,
        )}
      </div>
      {field('image') ? (
        <div
          data-doc-field='image'
          className={cn(
            'flex min-w-0 flex-col gap-2 rounded-xl border p-3',
            pictureFirst && 'order-first',
          )}
          onDragOver={(event: DragEvent) => event.preventDefault()}
          onDrop={(event: DragEvent) => {
            event.preventDefault();
            void takeFile(event.dataTransfer.files[0]);
          }}
        >
          <b className='text-14'>{label('image')}</b>
          <div className='flex min-h-48 flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-3 text-muted-foreground max-sm:min-h-32'>
            {values.image ? (
              <img
                src={values.image}
                alt={label('image')}
                className='max-h-48 max-w-full rounded-md object-contain'
              />
            ) : (
              <>
                <ImageIcon aria-hidden className='size-8' />
                <span className='text-13 max-sm:hidden'>
                  {t('stockShort.asset.drop')}
                </span>
              </>
            )}
            <input
              ref={fileRef}
              type='file'
              accept='image/png,image/jpeg,image/webp'
              className='sr-only'
              onChange={(event) => {
                void takeFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <div className='flex gap-2'>
              <Button
                type='button'
                variant='outline'
                className='pointer-coarse:h-11'
                onClick={() => fileRef.current?.click()}
              >
                <UploadIcon aria-hidden />
                {values.image
                  ? t('assetsOwn.image.change')
                  : t('assetsOwn.image.choose')}
              </Button>
              {values.image ? (
                <Button
                  type='button'
                  variant='ghost'
                  className='pointer-coarse:h-11'
                  onClick={() => set('image', '')}
                >
                  <Trash2Icon aria-hidden />
                  {t('assetsOwn.image.remove')}
                </Button>
              ) : null}
            </div>
            {dropped ? (
              <p role='alert' className='text-13 text-destructive'>
                {dropped}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A draft card in its drawer: the add form's fields, saved and confirmed from the drawer as every draft is. */
export function ShortAssetDraft({
  description,
  draft,
  onChange,
  problems,
  idPrefix,
  bar,
  refs,
  people,
  units,
  recordId,
  onReload,
}: ScreenFieldsProps & {
  readonly onChange: NonNullable<ScreenFieldsProps['onChange']>;
}): ReactElement {
  const { t } = useTranslation();
  // "Xác nhận" stands in the bar at the foot, beside "Lưu nháp" (the head of the drawer has no main button here).
  const step = useSubmitStep({
    type: 'asset',
    recordId: recordId ?? '',
    onChanged: onReload,
  });
  const stockOff = useFeatureOff('assetStock');
  const receipt = draft.values.purchaseReceipt ?? '';
  const set = (name: string, value: string): void => {
    const values = { ...draft.values, [name]: value };
    // The day it is ready is its purchase date too, as when it was added (de-bai-tai-san.md 1).
    if (name === 'availableForUseDate' && !values.purchaseReceipt)
      values.purchaseDate = value;
    onChange({ ...draft, values });
  };
  return (
    // As tall as the pane, so the bar stands at its foot under a short form too.
    <div className='flex min-h-[calc(100dvh-12rem)] flex-col sm:min-h-[calc(100dvh-8.5rem)] gap-4'>
      {receipt && !stockOff ? (
        <p className='text-14'>
          {t('stockShort.view.fromReceipt')} <ReceiptLink id={receipt} />
        </p>
      ) : null}
      <ShortAssetForm
        description={description}
        values={draft.values}
        set={set}
        problems={problems}
        idPrefix={idPrefix}
        pictureFirst
        refs={refs}
        people={people}
        units={units}
      />
      {bar ? (
        <div className='sticky bottom-0 z-10 mt-auto bg-card'>
          <DocBar
            shortcuts={!bar.pageSaves}
            onDiscard={bar.onDiscard}
            discardOnPhone
            busy={bar.busy}
            primary={{
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            sendInline
            send={
              step?.canSubmit
                ? {
                    label: step.label,
                    disabled: step.busy || bar.busy,
                    onSelect: step.send,
                  }
                : undefined
            }
          />
        </div>
      ) : null}
    </div>
  );
}

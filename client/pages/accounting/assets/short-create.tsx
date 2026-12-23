/**
 * "Thêm tài sản" of the short edition: a centred dialog with only what a workshop fills (de-bai-tai-san.md 1,
 * mau-the-tai-san.png). The card saved is the same as the full form's; the day it is ready for use is also its purchase date,
 * which the first "Nhận vào" movement is dated.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  Factory,
  ImageIcon,
  Trash2Icon,
  UploadIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { DatePicker } from '#components/date-picker';
import { DocField } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import { HeadTile } from '#components/head-tile';
import { FormDialog } from '#components/overlay/form-dialog';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { Kbd } from '#components/ui/kbd';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { useFormProblems } from '../../catalogs/errors.js';
import { draftOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { catalogModule } from '../../catalogs/modules.js';
import { pickProblem, shrinkPicture } from '../../me/profile-model.js';
import { useSendAfterSave } from '../../stock/use-send.js';
import { today } from '../invoices/draft.js';
import { landingOf } from '../invoices/edited.js';
import { DocControl } from '../payments/doc-control.js';
import { PersonCell, UnitCell } from './people.js';
import { ASSET_KEY } from './model.js';
import { ASSET_SCREEN } from './screens.js';

/** What "Thêm rồi nhập máy tiếp" keeps for the next machine. */
const KEPT = [
  'location',
  'availableForUseDate',
  'custodian',
  'department',
  'image',
] as const;

type Way = 'draft' | 'add' | 'next';

export function ShortAssetDialog({
  description,
}: {
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const links = useCatalogLinks('accounting');
  const listPath = links.listPath(ASSET_KEY) ?? '/accounting/assets';
  const search = params.size ? `?${params}` : '';
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const send = useSendAfterSave(ASSET_KEY);
  const fresh = (): CatalogDraft =>
    draftOf(description, undefined, {
      assetQuantity: '1',
      availableForUseDate: today(),
    });
  const [start, setStart] = useState<CatalogDraft>(fresh);
  const [draft, setDraft] = useState<CatalogDraft>(start);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [dropped, setDropped] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const values = draft.values;
  const field = (name: string) =>
    description.fields.find((item) => item.name === name);
  const label = (name: string): string => {
    const found = field(name);
    return found ? t(found.title) : name;
  };
  const set = (name: string, value: string): void => {
    setDraft((held) => ({
      ...held,
      values: { ...held.values, [name]: value },
    }));
    setProblems((held) => {
      const next = { ...held };
      delete next[name];
      return next;
    });
  };
  const edited = Object.keys(draft.values).filter(
    (name) => (draft.values[name] ?? '') !== (start.values[name] ?? ''),
  ).length;
  const close = (): void => {
    void navigate({ pathname: listPath, search }, { replace: true });
  };

  useEffect(() => {
    nameRef.current?.focus();
  }, [start]);

  async function save(way: Way): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    const missing: Record<string, string> = {};
    for (const name of ['assetName', 'location', 'availableForUseDate'])
      if (!(values[name] ?? '').trim())
        missing[name] = t('stockShort.asset.required', { field: label(name) });
    setProblems(missing);
    if (Object.keys(missing).length) return;
    const whole: CatalogDraft = {
      ...draft,
      values: { ...values, purchaseDate: values.availableForUseDate ?? '' },
    };
    const path = `documents/${ASSET_KEY}/records`;
    const body = ASSET_SCREEN.body!(description, whole);
    setBusy(true);
    let created: { id: string; number?: string } | undefined;
    try {
      created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { id: string; number?: string } }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      const found = problemsText.server(error, whole);
      setProblems(found);
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : (Object.values(found)[0] ??
              t(`docs.errors.${reason}`, {
                defaultValue: t(ASSET_SCREEN.text.createFailed),
              })),
      );
      setBusy(false);
      return;
    }
    if (!created) {
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${ASSET_KEY}`] });
    const sent = way !== 'draft' && (await send(created.id));
    setBusy(false);
    if (!sent)
      toaster.show({
        type: 'success',
        title: t(ASSET_SCREEN.text.created, { number: created.number ?? '' }),
      });
    // A refused "Thêm" leaves the person on the saved draft: a second press must not make a second card.
    if (way === 'next' && sent) {
      const blank = fresh();
      const next = {
        ...blank,
        values: {
          ...blank.values,
          ...Object.fromEntries(KEPT.map((name) => [name, values[name] ?? ''])),
        },
      };
      setStart(next);
      setDraft(next);
      setProblems({});
      return;
    }
    await navigate(landingOf(listPath, created.id, search), { replace: true });
  }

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

  const onKeyDown = (event: KeyboardEvent): void => {
    const command = event.ctrlKey || event.metaKey;
    if (command && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void save('draft');
    } else if (command && event.key === 'Enter') {
      event.preventDefault();
      void save('add');
    }
  };

  const cell = (
    name: string,
    node: ReactNode,
    required = false,
  ): ReactNode =>
    field(name) ? (
      <DocField
        name={name}
        label={label(name)}
        required={required}
        error={problems[name]}
        htmlFor={`asset-new-${name}`}
      >
        {node}
      </DocField>
    ) : null;
  const location = field('location');

  return (
    <FormDialog
      open
      onClose={close}
      dirty={edited > 0}
      busy={busy}
      size='xl'
      initialFocus={false}
      className='sm:max-w-[62.5rem]'
      header={
        <div className='flex items-center gap-3 border-b px-4 py-4 pr-14 sm:px-6'>
          <HeadTile
            icon={Factory}
            tone={catalogModule('accounting').tone}
            size={40}
          />
          <DialogTitle className='text-20 font-semibold'>
            {t('stockShort.asset.title')}
          </DialogTitle>
        </div>
      }
      footer={
        <div className='flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-6'>
          <span className='min-w-0 flex-1 text-13 text-muted-foreground max-sm:hidden'>
            {edited ? t('stockShort.asset.edited', { count: edited }) : ''}
          </span>
          <Button
            type='button'
            variant='ghost'
            className='pointer-coarse:h-11 max-sm:hidden'
            disabled={busy}
            onClick={close}
          >
            {t('doc.dialog.cancel')}
            <Kbd className='pointer-coarse:hidden'>Esc</Kbd>
          </Button>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:h-11 max-sm:flex-1'
            disabled={busy}
            onClick={() => void save('draft')}
          >
            {t('purchasingScreens.saveDraft')}
            <Kbd className='pointer-coarse:hidden'>Ctrl S</Kbd>
          </Button>
          <div className='flex max-sm:flex-1'>
            <Button
              type='button'
              className='rounded-r-none pointer-coarse:h-11 max-sm:flex-1'
              disabled={busy}
              onClick={() => void save('add')}
            >
              {t('stockShort.asset.title')}
              <Kbd className='bg-primary-foreground/20 text-primary-foreground pointer-coarse:hidden'>
                Ctrl ↵
              </Kbd>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type='button'
                    disabled={busy}
                    aria-label={t('stockShort.asset.more')}
                    className='rounded-l-none border-l border-primary-foreground/30 px-2 pointer-coarse:h-11 pointer-coarse:w-11'
                  />
                }
              >
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-80'>
                <DropdownMenuItem onClick={() => void save('next')}>
                  <span className='flex flex-col gap-0.5'>
                    <b>{t('stockShort.asset.next')}</b>
                    <span className='text-12 text-muted-foreground'>
                      {t('stockShort.asset.nextHint')}
                    </span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      }
    >
      <div
        onKeyDown={onKeyDown}
        data-slot='asset-short-form'
        className='grid gap-5 sm:grid-cols-[minmax(0,1fr)_18rem]'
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
              id='asset-new-assetName'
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
                    id='asset-new-location'
                    label={label('location')}
                    value={values.location ?? ''}
                    onChange={(next) => set('location', next)}
                    head={values}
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
                id='asset-new-availableForUseDate'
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
                id='asset-new-custodian'
                label={label('custodian')}
                value={values.custodian ?? ''}
                onChange={(next) => set('custodian', next)}
              />,
            )}
            {cell(
              'department',
              <UnitCell
                id='asset-new-department'
                label={label('department')}
                value={values.department ?? ''}
                onChange={(next) => set('department', next)}
              />,
            )}
          </div>
          {cell(
            'serialNumber',
            <Input
              id='asset-new-serialNumber'
              value={values.serialNumber ?? ''}
              onChange={(event) => set('serialNumber', event.target.value)}
              className='pointer-coarse:h-11'
            />,
          )}
        </div>
        {field('image') ? (
          <div
            data-doc-field='image'
            className='flex min-w-0 flex-col gap-2 rounded-xl border p-3'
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
    </FormDialog>
  );
}

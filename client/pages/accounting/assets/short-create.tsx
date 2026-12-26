/**
 * "Thêm tài sản" of the short edition: a centred dialog with only what a workshop fills (de-bai-tai-san.md 1,
 * mau-the-tai-san.png). The card saved is the same as the full form's; the day it is ready for use is also its purchase date,
 * which the first "Nhận vào" movement is dated.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, Factory } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { HeadTile } from '#components/head-tile';
import { FormDialog } from '#components/overlay/form-dialog';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Kbd } from '#components/ui/kbd';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import { useFormProblems } from '../../catalogs/errors.js';
import { draftOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { catalogModule } from '../../catalogs/modules.js';
import { useSendAfterSave } from '../../stock/use-send.js';
import { today } from '../invoices/draft.js';
import { landingOf } from '../invoices/edited.js';
import { ASSET_KEY } from './model.js';
import { ASSET_SCREEN } from './screens.js';
import { ShortAssetForm } from './short-form.js';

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
  const nameRef = useRef<HTMLInputElement>(null);
  const values = draft.values;
  const label = (name: string): string => {
    const found = description.fields.find((item) => item.name === name);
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
                ...refusalData(error),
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
    // A refused send is said on the draft: no "created" notice over it.
    if (way === 'draft')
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
      <ShortAssetForm
        description={description}
        values={values}
        set={set}
        problems={problems}
        failure={failure}
        nameRef={nameRef}
        onKeyDown={onKeyDown}
        idPrefix='asset-new'
      />
    </FormDialog>
  );
}

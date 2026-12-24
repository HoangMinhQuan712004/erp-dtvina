import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ChevronDown, CircleAlert } from 'lucide-react';
import {
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { CatalogOption } from '#components/catalog-picker';
import { useMediaQuery } from '#components/list-detail/layout';
import { useFeatureOff } from '#lib/features';
import { refusalData } from '#lib/refusal-metadata';
import {
  isShopCatalog,
  shopShortConfig,
} from '../manufacturing/short/shop-config.js';
import { useDraftPhoto, useSendAfterCreate } from '#components/item-photo';
import type { DocumentTypeDescription } from '#components/document-list';
import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { CATALOG_ICONS, CATALOG_SUBSYSTEM, type CatalogKey } from './config.js';
import { focusFirstInvalid, useFormProblems } from './errors.js';
import { GroupDialog } from './group-dialog/index.js';
import { isBoxCatalog, isSmallCatalog } from './group-dialog/model.js';
import { SmallDialog } from './small-dialog.js';
import { CatalogFields } from './fields.js';
import { Footer, ShortHead } from './item-short-dialog.js';
import { ItemKindPicker, ItemShortForm } from './item-short.js';
import { CustomerShortForm } from './customer-short.js';
import { PartyKindPicker } from './party-short.js';
import { SupplierShortForm } from './supplier-short.js';
import {
  createBody,
  draftOf,
  formFields,
  isBlankLine,
  problemsOf,
  untouchedProblems,
  type CatalogDraft,
} from './form-model.js';
import { catalogModule } from './modules.js';
import { useCatalogConfig } from './visible-config.js';
import { useVisibleDescription } from '#lib/visible-type';

export interface QuickCreateDialogProps {
  readonly target: CatalogKey;
  /** What the person had typed in the picker. */
  readonly name: string;
  readonly description: DocumentTypeDescription;
  /** Values the form starts with besides the catalog's own, such as the ones the settings name. */
  readonly defaults?: Readonly<Record<string, string>>;
  readonly onClose: () => void;
  /** The record is saved: the picker chooses it. */
  readonly onCreated: (option: CatalogOption) => void;
}

/**
 * The Add dialog of a catalog opened over the form that asked for it (docs/design/catalogs.md, "Tạo ngay từ ô chọn"):
 * the form below keeps what was typed, Cancel returns to it untouched, and saving closes this dialog and hands the new
 * record back. Same fields, same checks and same operation key as the Add page (`create.tsx`).
 */
export default function QuickCreateDialog({
  target,
  name,
  description: described,
  defaults,
  onClose,
  onCreated,
}: QuickCreateDialogProps): ReactElement {
  const description = useVisibleDescription(target, described);
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const problemsText = useFormProblems(description);
  const rootRef = useRef<HTMLFieldSetElement>(null);
  // An item added from a picker takes its picture here too; it is sent once the item exists.
  const photo = useDraftPhoto();
  const sendPhotoOf = useSendAfterCreate();
  const config = useCatalogConfig(target);
  const module = CATALOG_SUBSYSTEM[target];
  const tone = catalogModule(module).tone;
  const [initial] = useState(() =>
    draftOf(description, undefined, {
      ...config.defaults,
      ...defaults,
      name,
    }),
  );
  const [draft, setDraft] = useState<CatalogDraft>(initial);
  const [problems, setProblems] = useState<Record<string, ReactNode>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  // A catalog with a short list (`config.quick`) opens on it plus every required field; "Nhập đầy đủ" shows the whole form
  // (owner 2026-12-21: adding an item from a quotation asked for twelve boxes and three tables).
  // A short party form has its ten boxes on one screen, so its dialog is the whole form, not the short list.
  const shortEntry = useFeatureOff('fullEntry');
  const PartyForm = !shortEntry
    ? undefined
    : target === 'customer'
      ? CustomerShortForm
      : target === 'supplier'
        ? SupplierShortForm
        : undefined;
  // The item asked from a quotation is the same two-column form as "Thêm mặt hàng" of the list (owner 2026-12-24).
  const shortItem = shortEntry && target === 'item';
  const shortForm = shortItem || PartyForm !== undefined;
  const [full, setFull] = useState(!config.quick);
  const only =
    full || shortForm
      ? undefined
      : [
          ...new Set([
            ...(config.quick ?? []),
            ...formFields(description)
              .filter((field) => field.required)
              .map((field) => field.name),
          ]),
        ];

  const touch = useMediaQuery('(pointer: coarse)');
  // The name is filled in already, so the cursor goes to the first required field still empty.
  const firstEmpty =
    formFields(description).find(
      (field) =>
        field.name !== 'code' &&
        field.required &&
        !(initial.values[field.name] ?? '').trim(),
    )?.name ?? 'name';

  const changed = formFields(description)
    .filter(
      (field) =>
        (draft.values[field.name] ?? '') !== (initial.values[field.name] ?? ''),
    )
    .map((field) => t(field.title))
    // A line table with something typed in it counts as one changed field, named by its heading.
    .concat(
      (description.lines ?? [])
        .filter((line) =>
          (draft.lines[line.key] ?? []).some((row) => !isBlankLine(row)),
        )
        .map((line) => t(line.title)),
    );

  async function submit(): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    const found = problemsText.local(
      problemsOf(description, draft, (field) => t(field.title), config),
    );
    setProblems(found);
    // A problem in a field the short list leaves out opens the whole form, so the field it names is there to fix.
    if (only && Object.keys(found).some((path) => !only.includes(path)))
      setFull(true);
    if (Object.keys(found).length) {
      focusFirstInvalid(rootRef.current);
      return;
    }
    const path = `documents/${target}/records`;
    const body = createBody(description, draft);
    setBusy(true);
    try {
      const created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { id: string; code: string } }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      setBusy(false);
      if (!created) return;
      announceDataChange({ scopes: [`documents/${target}`] });
      const made = draft.values.name?.trim() ?? name;
      toaster.show({
        type: 'success',
        title: t('catalogs.picker.created', { name: made }),
      });
      if (target === 'item') sendPhotoOf(created.id, made, photo.file);
      onCreated({
        id: created.id,
        code: created.code,
        name: made,
        active: true,
      });
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      const fields: Record<string, ReactNode> =
        reason === 'NUMBER_TAKEN'
          ? { code: t('catalogs.errors.codeExists', { code: body.code ?? '' }) }
          : problemsText.server(error, draft);
      setProblems(fields);
      if (only && Object.keys(fields).some((path) => !only.includes(path)))
        setFull(true);
      if (!Object.keys(fields).length)
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${reason}`, { ...refusalData(error),
                defaultValue: t('catalogs.common.createFailed'),
              }),
        );
      setBusy(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
    }
  }

  // This dialog sits inside the form below in React's tree, so its keys would reach that form's own Enter handler and
  // save it: Enter is settled here and goes no further.
  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Enter') return;
    event.stopPropagation();
    // The short form's foot is its own, so `Ctrl Enter` is bound here.
    if (shortForm && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit();
      return;
    }
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing ||
      !(event.target instanceof HTMLInputElement) ||
      event.target.getAttribute('role') === 'combobox'
    )
      return;
    event.preventDefault();
    void submit();
  }

  const kindField = target === 'customer' ? 'customerType' : 'supplierType';
  const partyKind = PartyForm
    ? formFields(description).find((field) => field.name === kindField)
    : undefined;
  const change = (next: CatalogDraft): void => {
    setDraft(next);
    setProblems((held) => untouchedProblems(held, draft, next));
  };
  const kind = shortItem
    ? formFields(description).find((field) => field.name === 'itemType')
    : undefined;
  const undo = (): void => {
    setDraft(initial);
    setProblems({});
    setFailure(undefined);
  };
  const alert = failure ? (
    <Alert variant='destructive'>
      <CircleAlert />
      <AlertTitle>{failure}</AlertTitle>
    </Alert>
  ) : null;

  if (shortEntry && isSmallCatalog(target))
    return (
      <SmallDialog
        config={config}
        tone={tone}
        description={description}
        initialName={name}
        once
        onClose={onClose}
        onSaved={onCreated}
      />
    );

  if (shortEntry && isBoxCatalog(target))
    return (
      <GroupDialog
        config={config}
        tone={tone}
        description={description}
        initialName={name}
        once
        onClose={onClose}
        onSaved={onCreated}
      />
    );

  const fields = {
    place: { module, key: target, name: target, path: '' },
    config,
    description,
    draft,
    onChange: change,
    problems,
    mode: 'create',
    idPrefix: `catalog-quick-${target}`,
    autoFocus: touch ? undefined : firstEmpty,
    kindInHead: true,
  } as const;

  if (shortForm)
    return (
      <FormDialog
        open
        onClose={onClose}
        size='lg'
        // 87.5% on a low laptop window, as the form it opens from (.agents/rules/components.md).
        className={cn(
          'laptop-zoom',
          shortItem
            ? 'sm:max-w-[min(74rem,calc(100vw-3rem))]'
            : 'sm:max-w-[min(62.5rem,calc(100vw-3rem))]',
        )}
        dirty={changed.length > 0 || !!photo.file}
        busy={busy}
        header={
          <ShortHead config={config} tone={tone}>
            {partyKind ? (
              <PartyKindPicker
                field={partyKind}
                value={draft.values[kindField] ?? ''}
                onChange={(next) =>
                  change({
                    ...draft,
                    values: { ...draft.values, [kindField]: next },
                  })
                }
              />
            ) : null}
            {kind && draft.values.isFixedAsset !== 'true' ? (
              <ItemKindPicker
                field={kind}
                value={draft.values.itemType ?? ''}
                onChange={(itemType) =>
                  change({ ...draft, values: { ...draft.values, itemType } })
                }
              />
            ) : null}
          </ShortHead>
        }
        footer={
          <Footer
            busy={busy}
            changed={changed}
            errorCount={Object.keys(problems).length}
            onNextError={() => focusFirstInvalid(rootRef.current)}
            onUndo={undo}
            keptNote=''
            primary={t(`catalogs.${target}.new`)}
            onSubmit={() => void submit()}
            again={false}
            split={
              target === 'customer'
                ? {
                    note: '',
                    changedText: t('sales.customerShort.changed', {
                      count: changed.length,
                    }),
                  }
                : undefined
            }
          />
        }
      >
        <fieldset
          ref={rootRef}
          disabled={busy}
          onKeyDown={onKeyDown}
          data-slot='quick-create'
          className='-mx-4 -my-5 min-w-0 sm:-mx-(--overlay-pad)'
        >
          {alert ? <div className='px-4 pt-4 sm:px-6'>{alert}</div> : null}
          {PartyForm ? (
            <PartyForm {...fields} />
          ) : (
            <ItemShortForm {...fields} photo={photo.box()} />
          )}
        </fieldset>
      </FormDialog>
    );

  return (
    <FormDialog
      open
      onClose={onClose}
      // Wide enough for the four-part grid (36rem of its own): name and code on one row, group, kind and unit on the next.
      size='lg'
      className='laptop-zoom'
      dirty={changed.length > 0 || !!photo.file}
      busy={busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={CATALOG_ICONS[target]} tone={tone} />}
          eyebrow={t(`catalogs.${target}.new`)}
          title={draft.values.name?.trim() || t(`catalogs.${target}.newTitle`)}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t(`catalogs.${target}.new`),
            busy,
            pendingLabel: t('catalogs.common.adding'),
            onClick: () => void submit(),
          }}
          changed={changed}
          onUndo={undo}
          errorCount={Object.keys(problems).length}
        />
      }
    >
      <fieldset
        ref={rootRef}
        disabled={busy}
        onKeyDown={onKeyDown}
        data-slot='quick-create'
        className='flex min-w-0 flex-col gap-4'
      >
        {alert}
        {target === 'item' ? photo.box() : null}
        <CatalogFields
          place={{ module, key: target, name: target, path: '' }}
          config={
            shortEntry && isShopCatalog(target)
              ? shopShortConfig(config)
              : config
          }
          description={description}
          draft={draft}
          onChange={change}
          problems={problems}
          mode='create'
          idPrefix={`catalog-quick-${target}`}
          autoFocus={touch ? undefined : firstEmpty}
          only={only}
        />
        {only ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            data-slot='quick-create-more'
            className='-ml-2.5 self-start text-primary'
            onClick={() => setFull(true)}
          >
            <ChevronDown />
            {t('catalogForm.quickMore')}
          </Button>
        ) : null}
      </fieldset>
    </FormDialog>
  );
}

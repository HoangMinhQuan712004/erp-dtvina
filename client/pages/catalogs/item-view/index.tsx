import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpen, CircleOff, RotateCcw, UserPlus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate } from 'react-router';

import { DocBar } from '#components/document-form';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { ConfirmDialog } from '#components/overlay';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  isEditable,
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { AssignDialog } from '#components/record-page/record-assignments';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { hidesCode } from '#hooks/use-erp-settings';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import { useRoutePaths } from '../../accounting/home/use-route-paths.js';
import { subjectOf, useCatalogActions } from '../actions.js';
import type { CatalogConfig } from '../config.js';
import { focusFirstInvalid, invalidForm, useFormProblems } from '../errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../form-model.js';
import { ItemShortForm } from '../item-short.js';
import { useCatalogLinks } from '../links.js';
import { STATE_TONES, stateOf } from '../list-model.js';
import type { CatalogPlace } from '../modules.js';
import { CATALOG_PARTS } from '../parts.js';
import { changedCount, errorsAfter, type Edits } from '../edit-state.js';

import {
  itemPagePath,
  priceChanges,
  type ItemPageBundle,
  type PriceEdits,
} from './data.js';
import { ItemDeclare } from './declare.js';
import { ItemKeyFields, ItemLeft } from './left.js';
import { ItemOverviewTab } from './overview.js';

/** The tabs of the full record this screen keeps as they are. */
const KEPT_TABS = ['variants', 'lots', 'serials', 'quality'];

/**
 * The record of an item in a project of short forms (chủ dự án 2026-12-22, mock mau-xem-mat-hang): the picture, the stock
 * and the key fields stay on the left, and the tabs are Tổng quan, Khai báo and Mã vạch. Everything is edited in place
 * into one draft with one save bar.
 */
export function ItemRecord({
  place,
  config,
  id,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const search = usePageSearch();
  const type = 'item';
  const [bundle, setBundle] = useState<ItemPageBundle>();
  const description = useVisibleDescription(type, bundle?.description);
  const overview = bundle?.overview;
  const links = useCatalogLinks(place.module);
  const listPath = links.listPath(type) ?? `/${place.module}${place.path}`;
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [prices, setPrices] = useState<PriceEdits>({});
  const [asking, setAsking] = useState(false);
  const [assigning, setAssigning] = useState(false);
  // No room beside the tabs (tablet, phone): the key fields close the first tab instead.
  const [stacked, setStacked] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const lotsOff = useFeatureOff('batchExpiry');
  const serialsOff = useFeatureOff('serialNumbers');
  const qualityOff = useFeatureOff('qualityInspection');
  const variantsOff = useFeatureOff('itemVariants');
  const ledgerPath = useRoutePaths(['stockLedger']).get('stockLedger');

  const record = bundle?.record;
  const stored =
    description && record ? draftOf(description, record) : undefined;
  const stamp = record ? textOf(record.updatedAt) : '';
  // What is typed stays over a record read again; an untouched or saved form follows the record.
  const kept =
    description &&
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const priceBody = priceChanges(overview?.prices, prices);
  const changed =
    (description ? changedCount(description, kept) : 0) +
    Object.keys(priceBody).length;
  const dirty = changed > 0;
  const mayEdit = bundle
    ? isEditable(bundle) && bundle.record.active !== false
    : false;

  const actions = useCatalogActions(place, {
    onDeleted: async () => {
      // What was typed goes with the record: leaving asks nothing.
      flushSync(() => {
        setEdits(undefined);
        setPrices({});
        setDeleted(true);
      });
      await navigate(listTo, { replace: true });
    },
  });

  const discard = useCallback(() => {
    setEdits(undefined);
    setPrices({});
  }, []);

  const save = useCallback(async () => {
    if (!description) return;
    const body = edits && changesOf(description, edits.base, edits.draft);
    if (body && edits) {
      const found = problems.local(
        problemsOf(description, edits.draft, (field) => t(field.title), config),
      );
      if (Object.keys(found).length) throw invalidForm(found);
      const path = recordPath(type, id);
      try {
        const saved = await submission.run({ path, body }, (key, signal) =>
          api
            .request({
              path,
              method: 'PATCH',
              json: body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
        );
        if (!saved) return;
      } catch (error) {
        settleSubmission(submission, error);
        const failed = problems.server(error, edits.draft);
        requestAnimationFrame(() => focusFirstInvalid(rootOfRecord()));
        throw Object.keys(failed).length ? invalidForm(failed, error) : error;
      }
      // The saved values stay on screen until the record is read again.
      setEdits({ ...edits, base: edits.draft });
    }
    const written = priceChanges(overview?.prices, prices);
    if (Object.keys(written).length) {
      await api.request({
        path: `stock/items/${encodeURIComponent(id)}/prices`,
        method: 'PUT',
        json: written,
      });
    }
    announceDataChange({
      scopes: [`documents/${type}`, 'documents/priceList', 'stock/panel'],
    });
    setPrices({});
  }, [
    api,
    config,
    description,
    edits,
    id,
    overview,
    prices,
    problems,
    submission,
    t,
  ]);

  const goods = draft ? (draft.values.itemType ?? 'goods') === 'goods' : true;
  const template = record?.hasVariants === true && !variantsOff;
  const stocked =
    record !== undefined &&
    record.itemType !== 'service' &&
    record.isStockItem !== false &&
    !template;
  const parentId =
    typeof record?.variantOf === 'string' ? record.variantOf : '';

  const edit = (page: RecordPageContextValue, next: CatalogDraft): void => {
    if (!description || !draft || !stored) return;
    setEdits({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    const still = errorsAfter(page.errors, description, config, draft, next);
    if (still) page.replaceErrors(still);
  };
  const setValue =
    (page: RecordPageContextValue) => (name: string, value: string) => {
      if (draft)
        edit(page, { ...draft, values: { ...draft.values, [name]: value } });
    };

  const formProps = (page: RecordPageContextValue) => ({
    place,
    config,
    description: description!,
    draft: draft!,
    problems: page.errors,
    refs: page.bundle.refs?.catalogs,
    idPrefix: `catalog-${place.key}`,
    recordId: id,
  });
  const loading = <Skeleton className='h-40 w-full' />;

  const keyFields = (page: RecordPageContextValue): ReactNode =>
    draft ? (
      <fieldset disabled={!mayEdit} className='contents'>
        <ItemKeyFields
          place={place}
          overview={overview}
          values={draft.values}
          refs={page.bundle.refs?.catalogs}
          editable={mayEdit}
          stocked={stocked && goods}
          uomLocked={(overview?.panel.ledgerRows ?? 0) > 0}
          prices={prices}
          onValue={setValue(page)}
          onPrice={(side, value) =>
            setPrices((held) => ({ ...held, [side]: value }))
          }
        />
      </fieldset>
    ) : null;

  const declare = (page: RecordPageContextValue): ReactElement =>
    description && draft ? (
      <ItemDeclare
        {...formProps(page)}
        mode='edit'
        onChange={mayEdit ? (next) => edit(page, next) : undefined}
        ledgerRows={overview?.panel.ledgerRows ?? 0}
        nextBatch={overview?.panel.nextBatch ?? null}
        panel={overview?.panel}
        code={hidesCode(config) ? null : textOf(page.bundle.record.code)}
        now={overview?.warehouses ?? []}
      />
    ) : (
      loading
    );

  const lineCount = (line: string): number | undefined =>
    draft?.lines[line]?.length;
  const fieldNames = description
    ? formFields(description).map((field) => field.name)
    : [];
  const kind = bundle && !stocked ? 'declare' : 'overview';
  const tabs = [
    {
      // The first tab has no address of its own: an item with no stock opens straight on what it is.
      value: 'info',
      label: t(
        kind === 'declare' ? 'itemView.declareTab' : 'itemView.overviewTab',
      ),
      fields: kind === 'declare' ? [...fieldNames, 'lines.itemReorders'] : [],
      content: (page: RecordPageContextValue) =>
        kind === 'declare' ? (
          <div className='grid gap-5'>
            {declare(page)}
            {stacked ? keyFields(page) : null}
          </div>
        ) : overview ? (
          <ItemOverviewTab
            id={id}
            overview={overview}
            parentId={parentId}
            editable={page.editable}
            after={stacked ? keyFields(page) : null}
          />
        ) : (
          loading
        ),
    },
    {
      value: 'declare',
      label: t('itemView.declareTab'),
      fields: [
        ...fieldNames,
        'lines.itemReorders',
        'lines.uoms',
        'lines.variantAttributes',
      ],
      hidden: kind === 'declare',
      content: declare,
    },
    {
      value: 'barcodes',
      label: t('itemView.barcodeTab'),
      fields: ['lines.barcodes'],
      count: lineCount('barcodes'),
      hidden:
        template || !description?.lines.some((line) => line.key === 'barcodes'),
      content: (page: RecordPageContextValue) =>
        description && draft ? (
          <fieldset disabled={!mayEdit} className='contents'>
            <ItemShortForm
              {...formProps(page)}
              mode='edit'
              barcodes='only'
              onChange={(next) => edit(page, next)}
            />
          </fieldset>
        ) : (
          loading
        ),
    },
    ...(CATALOG_PARTS.item?.tabs?.((key) => t(key)) ?? [])
      .filter((tab) => KEPT_TABS.includes(tab.value))
      .map((tab) => ({
        ...tab,
        hidden: {
          variants: !template,
          lots: lotsOff || record?.hasBatchNo !== true || template,
          serials: serialsOff || record?.hasSerialNo !== true || template,
          quality: qualityOff || template,
        }[tab.value],
      })),
  ];

  return (
    <>
      <DocumentRecordDrawer
        type={type}
        recordId={id}
        bundleFrom={itemPagePath(id)}
        width={DRAWER_WIDTH.shortLines}
        icon={config.icon}
        list={{ label: t(`catalogs.${type}.title`), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={(current) => textOf(current.record.name)}
        code={(current) =>
          hidesCode(config) ? null : textOf(current.record.code)
        }
        badges={(current) => {
          const state = stateOf(current.record);
          return (
            <>
              <BundleReport bundle={current} onBundle={setBundle} />
              {state === 'active' ? (
                <span
                  data-slot='badge'
                  className='inline-flex rounded-[7px]! bg-tone-green-surface px-2.5 py-1 text-[13px] leading-none font-semibold whitespace-nowrap text-tone-green-foreground'
                >
                  {t('stockUi.item.inUse')}
                </span>
              ) : (
                <StatusBadge tone={STATE_TONES[state]} size='sm'>
                  {t(`catalogs.state.${state}`)}
                </StatusBadge>
              )}
            </>
          );
        }}
        blocks={['assignments', 'owner']}
        comments
        sideColumn={false}
        summaryFold={false}
        fieldLabel={(name) => {
          const field = description
            ? formFields(description).find((item) => item.name === name)
            : undefined;
          return field && !field.common
            ? t(field.title)
            : t(`documents.columns.${name}`, { defaultValue: name });
        }}
        leftColumn={(page) =>
          draft ? (
            <fieldset disabled={!mayEdit} className='contents'>
              <ItemLeft
                id={id}
                imageFileId={textOf(page.bundle.record.imageFileId) || null}
                overview={overview}
                editable={mayEdit}
                stocked={stocked && goods}
                onStacked={setStacked}
              >
                {stacked ? null : keyFields(page)}
              </ItemLeft>
            </fieldset>
          ) : (
            loading
          )
        }
        foot={(page) => {
          return dirty ? (
            <DocBar
              edited={changed}
              errors={Object.keys(page.errors).length}
              onNextError={() => focusFirstInvalid(rootOfRecord())}
              onDiscard={() => setAsking(true)}
              primary={{
                label: t('recordPage.save'),
                shortcut: 'Ctrl S',
                onSelect: () => void page.save(),
              }}
              busy={page.saving}
              // The record page binds Ctrl S itself.
              shortcuts={false}
            />
          ) : null;
        }}
        tabs={tabs}
        saveInHeader={false}
        stateActions={(page) => (
          <>
            {ledgerPath && stocked ? (
              <Button
                variant='outline'
                // A plain button: grey edge, ink text (mock).
                className='border-input! text-foreground! pointer-coarse:min-h-11 pointer-coarse:min-w-11'
                nativeButton={false}
                title={t('itemView.ledger')}
                render={
                  <Link to={`${ledgerPath}?item=${encodeURIComponent(id)}`} />
                }
              >
                <BookOpen aria-hidden />
                <span className='@max-xl/record:sr-only'>
                  {t('itemView.ledger')}
                </span>
              </Button>
            ) : null}
            {page.bundle.record.active === false &&
            page.bundle.permissions.update ? (
              <Button
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={() =>
                  void actions.setActive(subjectOf(page.bundle.record), true)
                }
              >
                <RotateCcw aria-hidden />
                {t('catalogs.common.reactivate')}
              </Button>
            ) : null}
          </>
        )}
        menuItems={({ record: current, permissions }) => [
          {
            key: 'assign',
            label: t('todo.block.add'),
            icon: UserPlus,
            onSelect: () => setAssigning(true),
          },
          ...(permissions.update
            ? [
                {
                  key: 'active',
                  label: t(
                    current.active === false
                      ? 'catalogs.common.reactivate'
                      : 'catalogs.common.deactivate',
                  ),
                  icon: current.active === false ? RotateCcw : CircleOff,
                  separatorBefore: true,
                  // Unsaved changes would be lost to a record that then reads only.
                  disabled: dirty && current.active !== false,
                  onSelect: () =>
                    void actions.setActive(
                      subjectOf(current),
                      current.active === false,
                    ),
                },
              ]
            : []),
        ]}
        onDelete={({ record: current }) =>
          actions.askDelete(subjectOf(current))
        }
        dirty={dirty}
        onSave={save}
        onDiscard={discard}
        watch={
          deleted
            ? []
            : [
                `documents/${type}`,
                'documents/priceList',
                'stock/panel',
                'stock/valuation',
              ]
        }
      />
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('catalogForm.edit.discardTitle', { count: changed })}
        confirmLabel={t('catalogForm.edit.discard')}
        cancelLabel={t('catalogForm.edit.stay')}
        onConfirm={() => {
          setAsking(false);
          discard();
        }}
      />
      {actions.dialog}
      <AssignDialog
        open={assigning}
        onClose={() => setAssigning(false)}
        type={type}
        recordId={id}
        onDone={() => announceDataChange({ scopes: [`documents/${type}`] })}
      />
    </>
  );
}

const rootOfRecord = (): HTMLElement | null =>
  document.querySelector('[data-slot=record-page]');

/** Hands the record the page read to the screen, which lives above the page. */
function BundleReport({
  bundle,
  onBundle,
}: {
  readonly bundle: RecordPageBundle;
  readonly onBundle: (bundle: ItemPageBundle) => void;
}): null {
  // The screen's own read answers the fields beyond the record page's bundle.
  useEffect(
    () => onBundle(bundle as ItemPageBundle),
    [bundle, onBundle],
  );
  return null;
}

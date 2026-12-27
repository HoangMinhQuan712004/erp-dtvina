import { useDraftWording } from '#hooks/use-draft-wording';
import { useAfterPaint } from '#hooks/use-after-paint';
import { useOneRun } from '#hooks/use-one-run';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { CircleAlert, Send } from 'lucide-react';

import { refusalData } from '#lib/refusal-metadata';
import { usePageLeave } from '../../../routing/route-leave-boundary.js';

import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { useShortLineWidth } from '#components/short-line-drawer';
import { HeadTile } from '#components/head-tile';
import {
  useSourceWork,
  sourceKeyOf,
  sourcesIn,
} from '#components/assignment/use-source-work';
import { Alert, AlertTitle } from '#components/ui/alert';
import { WorkHeldContext } from '#components/draft-papers';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { AmendNote } from '#components/amend-note';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { handRefused } from '#components/approval/send-refused';
import { approverOf, sendWording } from '#components/approval/send-preview';
import { announceDataChange } from '#hooks/use-data-changes';
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { focusFirstInvalid, useFormProblems } from '../../catalogs/errors.js';
import {
  createBody,
  type LineDraft,
  draftOf,
  problemsOf,
  untouchedProblems,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { catalogModule } from '../../catalogs/modules.js';
import {
  draftFromOriginal,
  draftWithCard,
  today,
  withPseudo,
  type InvoiceForm,
} from './draft.js';
import { useBuyingListLock } from '../../purchasing/invoice/buying-list-model.js';
import { usesShortInvoice } from '../../purchasing/invoice/invoice-short-model.js';
import { usesShortSale } from '../../sales/invoice/short/model.js';
import { useInvoiceSettings } from './engine.js';
import { editedCells, landingOf, rebase } from './edited.js';
import { InvoiceForm as InvoiceFormView } from './form.js';
import {
  INVOICE_KINDS,
  checkConfigOf,
  itemsSpec,
  type InvoiceKind,
} from './kinds.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

function CreateHead({
  kind,
  eyebrow,
  title,
  action,
}: {
  readonly kind: InvoiceKind;
  readonly eyebrow?: string;
  readonly title: string;
  /** "Xác nhận" / "Gửi duyệt" of a purchase invoice not saved yet. */
  readonly action?: ReactNode;
}): ReactElement {
  const controls = useDrawerHeadControls();
  const tone = catalogModule(kind.module).tone;
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={kind.icon} tone={tone} size={40} />
      <div className='min-w-0 flex-1'>
        {eyebrow ? (
          <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        ) : null}
        <h2 className='font-heading text-xl font-semibold break-words'>
          {title}
        </h2>
      </div>
      {action}
      {controls?.end}
    </header>
  );
}

function CreateForm({
  kind,
  description,
}: {
  readonly kind: InvoiceKind;
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('returnAgainst');
    kept.delete('receipt');
    kept.delete('order');
    kept.delete(AMEND_PARAM);
    kept.delete('form');
    kept.delete('fromAsset');
    kept.delete('sellQty');
    return kept.size ? `?${kept}` : '';
  });
  const links = useCatalogLinks(kind.module);
  const listPath = links.listPath(kind.type) ?? kind.path;
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const { settings, company, ready } = useInvoiceSettings(kind);
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);

  // A return starts from the invoice it is against (Create > Return / Credit Note, sales_invoice.js:111-118).
  const against = params.get('returnAgainst') ?? '';
  const form: InvoiceForm = against ? 'return' : 'regular';
  const original = useListData<{ data: Record<string, unknown> }>(
    `documents/${kind.type}/records/${encodeURIComponent(against)}`,
    { active: Boolean(against) },
  );
  const fromOriginal =
    description && ready && original.data && form !== 'regular'
      ? draftFromOriginal(
          kind,
          description,
          original.data.data,
          form,
          settings.roundingMethod,
        )
      : undefined;
  // The module's own reads: the word of the head button, and the warehouse goods come into or leave from. A purchase invoice that
  // names no receipt brings the goods in itself (mua-hang-ui.md 3).
  const formSettings = useListData<{
    data: {
      company: { defaultWarehouse?: string | null };
      submitLabel?: 'submit' | 'confirm';
    };
  }>(`${kind.key === 'purchase' ? 'purchasing' : 'sales'}/formSettings`);
  const direct =
    kind.key === 'purchase' &&
    !params.get('receipt') &&
    !params.get('order') &&
    Boolean(description?.fields.some((field) => field.name === 'updateStock'));
  const warehouse = formSettings.data?.data.company.defaultWarehouse ?? '';
  // Both start on an empty row (below), a sale made from an order or a note as well: its rows then replace the empty one.
  const fresh =
    description && (!direct || formSettings.data)
      ? withPseudo(
          draftOf(description, undefined, {
            postingDate: today(),
            // B17: a new voucher is in the company's currency at rate 1 until another currency is chosen.
            currency: COMPANY_CURRENCY,
            conversionRate: '1',
            // A direct purchase always takes its goods into stock, with or without a default warehouse: they never go on the way by accident.
            ...(direct ? { updateStock: 'true', setWarehouse: warehouse } : {}),
            // The receivable or payable account starts as the company's, as the party's own replaces it when one is picked;
            // left empty it would be a second thing to fix when a customer is missing.
            [kind.accountField]:
              (kind.key === 'sales'
                ? company.defaultReceivableAccount
                : company.defaultPayableAccount) ?? '',
          }),
        )
      : undefined;
  // B20-2: "Bán" on a card opens a sales invoice with the card in its first row (`?fromAsset=<id>&sellQty=<n>`).
  const fromAsset = kind.key === 'sales' ? (params.get('fromAsset') ?? '') : '';
  const card = useListData<{ data: Record<string, unknown> }>(
    `documents/asset/records/${encodeURIComponent(fromAsset)}`,
    { active: Boolean(fromAsset) },
  );
  const withCard =
    fresh && card.data
      ? draftWithCard(fresh, card.data.data, Number(params.get('sellQty')))
      : undefined;
  // Sửa đổi: the form opens on the copy of the cancelled invoice and saves nothing until it is saved (form.js amend_doc).
  const amend = useAmendDraft(kind.type);
  const firstLine = itemsSpec(kind).newLine;
  // A new invoice opens on one empty row, ready for its item, as the quotation, the order and the note do.
  const opened =
    fresh && (direct || kind.key === 'sales')
      ? {
          ...fresh,
          lines: {
            ...fresh.lines,
            items: [
              {
                key: 'first',
                values: {
                  ...(typeof firstLine === 'function'
                    ? firstLine([], fresh.values)
                    : firstLine),
                },
              },
            ],
          },
        }
      : fresh;
  const amended =
    description && amend.draft
      ? withPseudo(draftOf(description, amend.draft.record))
      : undefined;
  const start = amend.id
    ? amended
    : against
      ? fromOriginal
      : fromAsset
        ? withCard
        : opened;
  // What the form worked out or brought in on its own (the figures, the due date, the customer's details, an item's price)
  // moves the baseline too, so only what the person typed counts as "đã sửa".
  const [brought, setBrought] = useState<CatalogDraft>();
  const initial = brought ?? start;
  const draft = typed ?? initial;
  const wording = useDraftWording(kind.type, description, draft);
  // A buying list the person may not make: the head button stays shut too (the form's own bar is shut by the same hook).
  const listLocked = useBuyingListLock(
    kind.key === 'purchase' && draft?.values.purchaseKind === 'buyingList',
  ).locked;

  // The work of the order or note is someone else's (#309): said and locked as the form opens.
  // Read once: the address drops its source after the rows are read.
  const [[fromSource, named]] = useState(
    () => [sourceKeyOf(params), sourcesIn(params, kind.key)] as const,
  );
  const held = useSourceWork(
    kind.type,
    fromSource,
    fromSource && description && draft && !against
      ? {
          ...createBody(description, draft),
          sources: named,
        }
      : undefined,
  );
  const shut = held.shut;
  // Opened from a document that has nothing left (#309): nothing to save until the person picks who and what.
  const bare =
    Boolean(fromSource) &&
    (!draft?.values[kind.key === 'sales' ? 'customer' : 'supplier'] ||
      !draft.lines.items?.some((row) => row.values.itemCode));

  const edited = draft && initial ? editedCells(initial, draft) : 0;
  const dirty = typed !== undefined && edited > 0;
  const step = useSubmission();
  const submitRef = useRef<() => Promise<void>>(async () => undefined);
  const leave = usePageLeave(
    dirty && !busy,
    busy,
    () => {
      setTyped(undefined);
      setBrought(undefined);
    },
    {
      save: async () => {
        await submitRef.current();
        return savedRef.current;
      },
      summary: t('doc.leave.title', { count: edited }),
    },
  );

  function edit(change: CatalogDraft, work: { before: CatalogDraft }): void {
    // "Xuất kho luôn" just switched on: the goods leave from the company's warehouse until another is picked.
    const leaving =
      kind.key === 'sales' &&
      change.values.updateStock === 'true' &&
      draft?.values.updateStock !== 'true' &&
      !change.values.setWarehouse;
    const next =
      leaving && warehouse
        ? { ...change, values: { ...change.values, setWarehouse: warehouse } }
        : change;
    if (work.before !== change && start)
      setBrought((held) => rebase(held ?? start, work.before, next));
    setTyped(next);
    setProblems((held) =>
      draft ? untouchedProblems(held, draft, next) : held,
    );
  }

  const submit = (confirm = false): Promise<void> =>
    once.run(() => make(confirm));

  /** `confirm`: after saving, the draft is sent on; a refusal leaves the person on the saved draft. */
  async function make(confirm: boolean): Promise<void> {
    if (!description || !draft || busy || shut) return;
    setFailure(undefined);
    savedRef.current = false;
    // A Tab off the last cell leaves a new row holding only what a row starts with: it is not a line.
    const items = [...(draft.lines.items ?? [])];
    while (items.length > 1 && untouchedItem(items[items.length - 1]))
      items.pop();
    const typedDraft = { ...draft, lines: { ...draft.lines, items } };
    const found = problemsText.local(
      problemsOf(
        description,
        typedDraft,
        (field) => t(field.title),
        checkConfigOf(kind),
      ),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      focusFirstInvalid(rootRef.current);
      return;
    }
    const path = `documents/${kind.type}/records`;
    const made = createBody(description, typedDraft);
    const body = amend.draft ? { ...made, amendedFrom: amend.draft.id } : made;
    setSaving(true);
    let created: Created | undefined;
    try {
      created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: Created }>({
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
      const fields = problemsText.server(error, draft);
      setProblems(fields);
      if (!Object.keys(fields).length)
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${reason}`, {
                ...refusalData(error),
                defaultValue: t(`${kind.copy}.createFailed`),
              }),
        );
      setSaving(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setSaving(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${kind.type}`] });
    savedRef.current = true;
    leave.allow();
    // A refused send is said on the draft: no "created" notice over it.
    if (confirm) await send(created.id);
    else
      toaster.show({
        type: 'success',
        title: t(`${kind.copy}.created`, { number: created.number ?? '' }),
      });
    await navigate(landingOf(listPath, created.id, search), {
      replace: true,
    });
  }

  async function send(id: string): Promise<boolean> {
    const record = `documents/${kind.type}/records/${encodeURIComponent(id)}`;
    try {
      const { data } = await api.request<{
        data: { version: number; submitLabel: 'submit' | 'confirm' };
      }>({ path: `${record}/process` });
      const path = `${record}/transitions/submit`;
      const json = { expectVersion: data.version };
      const asked =
        data.submitLabel === 'submit'
          ? await approverOf(api, kind.type, id)
          : null;
      await step.run({ path, body: json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({ scopes: [`documents/${kind.type}`] });
      toaster.show({
        type: 'success',
        title: sendWording(t, data.submitLabel, undefined, asked).sent,
      });
      return true;
    } catch (error) {
      settleSubmission(step, error);
      const reason = (error as { reason?: string } | null)?.reason;
      const message = reason
        ? t(`docs.errors.${reason}`, {
            ...refusalData(error),
            defaultValue: t('approval.submit.failed'),
          })
        : t('approval.submit.failed');
      handRefused(
        id,
        {
          error,
          message,
          kind: description?.submitLabel === 'submit' ? 'submit' : 'confirm',
        },
        () => toaster.show({ type: 'error', title: message }),
      );
      return false;
    }
  }

  useEffect(() => {
    submitRef.current = () => submit();
  });

  // With a mouse, a new direct purchase starts in the item of its one row (`sua-mh2d-1.md` A), a sale at its customer, whose
  // prices, terms and tax the rows follow. Not under a finger: the keyboard would cover the head.
  const shownDraft = Boolean(description && draft && ready);
  // A short invoice keeps its send step in the bar at the foot, beside "Lưu nháp"; the head holds no button.
  const shortEntry = useFeatureOff('fullEntry');
  const width = useShortLineWidth(kind.type, DRAWER_WIDTH.invoice);
  const sendsFromBar =
    shortEntry &&
    Boolean(
      draft &&
      (kind.key === 'purchase'
        ? usesShortInvoice(draft.values)
        : usesShortSale(draft.values)),
    );
  useEffect(() => {
    if (!shownDraft || !(direct || kind.key === 'sales')) return;
    if (!window.matchMedia?.('(pointer: fine)').matches) return;
    const timer = window.setTimeout(() => {
      rootRef.current
        ?.querySelector<HTMLElement>(
          direct
            ? '[data-slot="doc-lines"] [role="combobox"]'
            : '[data-doc-field="customer"] [role="combobox"]',
        )
        ?.focus();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [shownDraft, direct, kind.key]);

  // No `<form>` (the overlay would count it as unsaved after saving); Ctrl+Enter saves, Enter in a cell moves down.
  function onKeyDown(event: KeyboardEvent): void {
    if (
      event.key !== 'Enter' ||
      event.defaultPrevented ||
      !(event.ctrlKey || event.metaKey)
    )
      return;
    event.preventDefault();
    void submit();
  }

  const title = t(`${kind.copy}.newTitle.${form}`);
  // The panel and its head first, the body in the frame after (.agents/rules/performance.md).
  const painted = useAfterPaint();
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${kind.type}`}
      className={width}
    >
      {/* No record page says the viewport here and the drawer's head stands above the form: the frame takes the column's
          rest (flex) instead of a height worked out from the screen, which scrolled an empty form by the head's height. */}
      <div
        className='flex min-h-full flex-col [--record-viewport-height:0px]'
        data-slot='invoice-create-drawer'
      >
        {leave.dialog}
        <CreateHead
          kind={kind}
          eyebrow={sendsFromBar ? undefined : t(`${kind.copy}.new`)}
          title={title}
          action={
            formSettings.data && draft && !sendsFromBar ? (
              <Button
                type='button'
                className='pointer-coarse:min-h-11'
                disabled={busy || listLocked || shut || bare}
                onClick={() => void submit(true)}
              >
                <Send aria-hidden />
                {wording.label}
              </Button>
            ) : null
          }
        />
        {held.notice ? (
          <div className='px-3 pt-3 sm:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{held.notice}</AlertTitle>
            </Alert>
          </div>
        ) : null}
        <AmendNote draft={amend.draft} />
        <div className='@container/overlay flex min-w-0 flex-1 flex-col'>
          {/* `contents`: a fieldset gives its children no height to fill. */}
          <fieldset
            ref={rootRef}
            disabled={busy || shut}
            onKeyDown={onKeyDown}
            className='contents'
          >
            {description && draft && ready && !painted ? null : description &&
              draft &&
              ready ? (
              <WorkHeldContext.Provider value={Boolean(held.notice)}>
                <InvoiceFormView
                  kind={kind}
                  description={description}
                  draft={draft}
                  onChange={edit}
                  problems={problems}
                  idPrefix={`${kind.key}-new`}
                  failure={failure}
                  strip={
                    form !== 'regular' ? (
                      <p
                        data-slot='against-note'
                        className='mb-4 rounded-lg border bg-muted/40 px-3 py-2 text-sm'
                      >
                        {t(`accountingInvoice.against.${form}`, {
                          number:
                            typeof original.data?.data.number === 'string'
                              ? original.data.data.number
                              : '',
                        })}
                      </p>
                    ) : undefined
                  }
                  save={{
                    primary: {
                      label:
                        kind.key === 'purchase'
                          ? t('purchasingScreens.saveDraft')
                          : t('sales.screens.invoice.bar.saveDraft'),
                      onSelect: () => void submit(),
                      disabled: bare,
                      shortcut: 'Ctrl S',
                      // The head holds the one bold button.
                      ...(formSettings.data
                        ? { variant: 'outline' as const }
                        : {}),
                    },
                    busy,
                    // A new invoice has nothing saved to differ from: the short foot says no "Đã sửa".
                    edited: shortEntry ? 0 : edited,
                    send:
                      sendsFromBar && formSettings.data
                        ? {
                            label: wording.label,
                            disabled: busy || listLocked || shut || bare,
                            onSelect: () => void submit(true),
                          }
                        : undefined,
                    onDiscard: () => {
                      setTyped(undefined);
                      setBrought(undefined);
                      setProblems({});
                      setFailure(undefined);
                    },
                  }}
                />
              </WorkHeldContext.Provider>
            ) : (
              <div className='px-3 py-4 @min-[40rem]/overlay:px-6'>
                <Skeleton className='h-24 w-full' />
              </div>
            )}
          </fieldset>
        </div>
      </div>
    </RouteDrawer>
  );
}

function CreatePage({ kind }: { readonly kind: InvoiceKind }): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${kind.type}`,
  );
  return <CreateForm kind={kind} description={described.data?.data} />;
}

const untouchedItem = (row: LineDraft): boolean =>
  ['itemCode', 'itemName', 'qty', 'rate', 'amount'].every(
    (name) =>
      !Number(row.values[name]) && !/[^0.]/u.test(row.values[name] ?? ''),
  );

export function SalesInvoiceCreatePage(): ReactElement {
  return <CreatePage kind={INVOICE_KINDS.sales} />;
}

export function PurchaseInvoiceCreatePage(): ReactElement {
  return <CreatePage kind={INVOICE_KINDS.purchase} />;
}

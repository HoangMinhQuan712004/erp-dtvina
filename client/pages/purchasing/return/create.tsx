import { useTranslation } from '@nocobase/i18n/client';
import { Undo2 } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { CreateHead, PurchaseCreateDrawer } from '../create-drawer.js';
import { ReturnPicker } from './picker.js';
import { ReturnForm } from './form.js';
import { NothingLeft } from './nothing-left.js';
import {
  draftOfSource,
  INVOICE_PATH,
  newReturnPath,
  onScreen,
  returnBody,
  RETURNS_PATH,
  type ReturnSource,
  type ReturnType,
} from './model.js';

function PlainDrawer({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <RouteDrawer
      title={t('purchasingReturns.newTitle')}
      bare
      className={DRAWER_WIDTH.invoice}
    >
      {/* The same head as every entry form: the subsystem's tile and a large title. */}
      <CreateHead icon={Undo2} title={t('purchasingReturns.newTitle')} />
      <div
        className='grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 py-4 sm:px-6'
        data-slot='return-pick'
      >
        {children}
      </div>
    </RouteDrawer>
  );
}

/** "Lập phiếu trả": first the document the goods came with. */
function PickSource(): ReactElement {
  const receipts = useDocumentCan('purchaseReceipt', 'create').can;
  const invoices = useDocumentCan('purchaseInvoice', 'create').can;
  return (
    <PlainDrawer>
      {receipts || invoices ? (
        <ReturnPicker
          supplierSource={`documents/${receipts ? 'purchaseReceipt' : 'purchaseInvoice'}/options/supplier`}
        />
      ) : null}
    </PlainDrawer>
  );
}

/** Nothing can be returned from the document: why, and where to go instead. */
function Blocked({ source }: { readonly source: ReturnSource }): ReactElement {
  const { t, i18n } = useTranslation();
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const receipt = source.type === 'purchaseReceipt';
  const back = `${receipt ? '/purchasing/purchase-receipts' : INVOICE_PATH}/${encodeURIComponent(source.id)}`;
  if (source.canCreate && source.reason === 'PURCHASING_RETURN_OVER')
    return (
      <PlainDrawer>
        <NothingLeft
          title={t(
            receipt
              ? 'shortForms.returnNothing.receipt'
              : 'shortForms.returnNothing.invoice',
            { number: source.number ?? '' },
          )}
          rows={source.lines.map((line) => {
            const said = {
              received: number(line.received),
              uom: line.uomName ?? '',
              warehouse: line.warehouseName ?? '',
            };
            return {
              key: line.sourceLineId,
              name: line.itemName ?? '',
              why: t(
                !(line.received > 0)
                  ? 'shortForms.returnNothing.notReceived'
                  : !((line.remaining ?? line.received) > 0)
                    ? 'shortForms.returnNothing.allReturned'
                    : line.warehouseName
                      ? 'shortForms.returnNothing.noStock'
                      : 'shortForms.returnNothing.noStockAnywhere',
                said,
              ),
            };
          })}
          to={back}
          back={t(
            receipt
              ? 'shortForms.returnNothing.backReceipt'
              : 'shortForms.returnNothing.backInvoice',
          )}
        />
      </PlainDrawer>
    );
  return (
    <PlainDrawer>
      <Alert>
        <AlertTitle>
          {!source.canCreate
            ? t('purchasingReturns.pick.denied')
            : source.reason === 'PURCHASING_RETURN_INVOICED'
              ? t('purchasingReturns.pick.invoiced', {
                  number: source.number ?? '',
                })
              : t(`docs.errors.${source.reason ?? ''}`, {
                  number: source.number ?? '',
                  defaultValue: t('purchasingReturns.form.cannot'),
                })}
        </AlertTitle>
      </Alert>
      {source.reason === 'PURCHASING_RETURN_INVOICED' ? (
        <ul className='grid gap-2 text-13'>
          {source.invoices.map((invoice) => (
            <li key={invoice.id}>
              <Link
                to={`${newReturnPath('purchaseInvoice', invoice.id)}&fromReceipt=${encodeURIComponent(source.id)}`}
                className='font-medium text-primary underline-offset-4 hover:underline'
              >
                {t('purchasingReturns.pick.fromInvoice', {
                  number: invoice.number ?? '',
                })}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link
          to={`${source.type === 'purchaseInvoice' ? INVOICE_PATH : '/purchasing/purchase-receipts'}/${encodeURIComponent(source.id)}`}
          className='text-13 font-medium text-primary underline-offset-4 hover:underline'
        >
          {source.number}
        </Link>
      )}
    </PlainDrawer>
  );
}

function NewReturn({
  type,
  id,
}: {
  readonly type: ReturnType;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = useVisibleDescription(type, described.data?.data);
  const read = useListData<{ data: ReturnSource }>(
    `purchasing/returns/source?${new URLSearchParams({ type, id }).toString()}`,
  );
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Come from a receipt that was invoiced: its lines lead, filled with what can still go back.
  const fromReceipt = params.get('fromReceipt');
  const answered = read.data?.data;
  const source = useMemo(
    () =>
      answered && fromReceipt
        ? {
            ...answered,
            lines: [...answered.lines].sort(
              (a, b) =>
                Number(b.receiptId === fromReceipt) -
                Number(a.receiptId === fromReceipt),
            ),
          }
        : answered,
    [answered, fromReceipt],
  );
  const initialDraft = useMemo(() => {
    if (!source) return undefined;
    const draft = draftOfSource(source);
    if (!fromReceipt) return draft;
    const items = draft.lines.items.map((row, index) => {
      const line = source.lines[index];
      return line.receiptId === fromReceipt && line.returnable > 0
        ? { ...row, values: { ...row.values, qty: String(line.returnable) } }
        : row;
    });
    return { ...draft, lines: { items } };
  }, [source, fromReceipt]);
  // Back to the picking table; typed work is asked about by the drawer's own leave question.
  const reselect = (): void => {
    const kept = new URLSearchParams(params);
    kept.delete('returnType');
    kept.delete('returnOf');
    kept.delete('fromReceipt');
    void navigate({ search: kept.size ? `?${kept}` : '' });
  };
  const oneDate = useFeatureOff('fullEntry');
  if (read.error)
    return (
      <PlainDrawer>
        <Alert variant='destructive'>
          <AlertTitle>{t('purchasingReturns.pick.loadFailed')}</AlertTitle>
        </Alert>
      </PlainDrawer>
    );
  if (source && (!source.canReturn || !source.canCreate))
    return <Blocked source={source} />;
  return (
    <PurchaseCreateDrawer
      typeKey={type}
      listPath={`${RETURNS_PATH}/${type}`}
      icon={Undo2}
      tone={oneDate ? 'blue' : 'amber'}
      title={t('purchasingReturns.newTitle')}
      // The short form's drawer names itself by the type ("Phiếu nhận mới"): a return keeps its own name.
      shortTitle={oneDate ? t('purchasingReturns.newTitle') : undefined}
      description={description}
      initial={undefined}
      initialDraft={initialDraft}
      body={(_made, draft) => returnBody(source!, draft, oneDate)}
      onScreen={onScreen}
      confirm={{
        label: t(`approval.submit.${source?.submitLabel ?? 'confirm'}`),
        inBar: true,
      }}
    >
      {(form) => (
        <ReturnForm
          source={source!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          bar={form.bar}
          idPrefix='purchase-return-new'
          onReselect={reselect}
        />
      )}
    </PurchaseCreateDrawer>
  );
}

/** A new return: of the document the address names, or first picking it. */
export function ReturnCreatePage(): ReactElement {
  const [params] = useSearchParams();
  const type = params.get('returnType');
  const id = params.get('returnOf');
  if (!id || (type !== 'purchaseReceipt' && type !== 'purchaseInvoice'))
    return <PickSource />;
  return <NewReturn key={`${type}-${id}`} type={type} id={id} />;
}

import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck, PackageMinus, Undo2, type LucideIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { textOf } from '../../catalogs/form-model.js';
import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { todayKey, WORK_ORDER_KEY } from '../work-order/model.js';
import { PaperFields } from './fields.js';
import {
  kindOf,
  orderOfSource,
  PAPER_PATH,
  typeOfKind,
  type PaperKind,
  type PaperType,
} from './model.js';

interface Defaults {
  readonly values: Readonly<Record<string, unknown>>;
  readonly rows: readonly Record<string, unknown>[];
}

interface Overview {
  readonly materials: readonly {
    readonly itemId: string;
    readonly required: number;
    readonly transferred: number;
  }[];
}

const ICON: Record<PaperKind, LucideIcon> = {
  transfer: PackageMinus,
  additional: PackageMinus,
  return: Undo2,
  entry: PackageCheck,
};

/**
 * The page that makes a paper of a work order: a drawer over the paper's list, opened with `?source=workOrder:<id>` (and `&kind=` for
 * an additional issue or a return). The server says what the head and the rows start with (`paperDefaults`); the paper is saved
 * as a draft joined to the order (`sources`), so it counts in the order's chain once it is confirmed.
 */
export function PaperCreatePage({
  fixedType,
}: {
  /** A type that has one kind only (the consumption paper); the issue and the entry read `?kind=`. */
  readonly fixedType?: PaperType;
}): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const orderId = orderOfSource(params.get('source'));
  const kind = kindOf(params.get('kind') ?? (fixedType === 'manufactureEntry' ? 'entry' : null));
  const type = fixedType ?? typeOfKind(kind);
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = useVisibleDescription(type, described.data?.data);
  const defaults = useListData<{ data: Defaults }>(
    `manufacturing/workOrders/${encodeURIComponent(orderId)}/paperDefaults?kind=${kind}`,
    { active: orderId !== '' && type !== 'manufactureConsumption' },
  );
  const order = useListData<{ data: { number?: string } }>(
    `documents/${WORK_ORDER_KEY}/records/${encodeURIComponent(orderId)}`,
    { active: orderId !== '' },
  );
  const overview = useListData<{ data: Overview }>(
    `manufacturing/workOrders/${encodeURIComponent(orderId)}/overview`,
    { active: orderId !== '' && (kind === 'transfer' || kind === 'additional') },
  );
  const needs = useMemo(
    () =>
      new Map(
        (overview.data?.data.materials ?? []).map((row) => [
          row.itemId,
          { need: row.required, done: row.transferred },
        ]),
      ),
    [overview.data],
  );
  const consumptionOnly = type === 'manufactureConsumption';
  const found = defaults.data?.data;
  const refused = orderId === '' || defaults.error;
  const day = todayKey();
  const initial =
    found || (consumptionOnly && orderId)
      ? {
          workOrderId: orderId,
          ...(found?.values ?? {}),
          postingDate: day,
          lines: { items: (found?.rows ?? []).map((row) => ({ ...row })) },
        }
      : refused
        ? { postingDate: day }
        : undefined;
  const title = t(
    `manufacturingScreens.paper.new.${consumptionOnly ? 'consumption' : kind}`,
  );
  return (
    <PurchaseCreateDrawer
      typeKey={type}
      listPath={PAPER_PATH[type]}
      icon={ICON[kind]}
      tone='amber'
      eyebrow={t(
        `manufacturingScreens.paper.title.${type}`,
      )}
      title={title}
      description={description}
      initial={initial}
      notice={
        orderId === ''
          ? t('manufacturingScreens.paper.noOrder')
          : defaults.error
            ? t('manufacturingScreens.paper.fromOrderFailed')
            : undefined
      }
      body={(made) => ({
        ...made,
        ...(orderId ? { sources: [{ type: WORK_ORDER_KEY, id: orderId }] } : {}),
      })}
      confirm={{
        label: t('manufacturingScreens.paper.confirm'),
        disabled: orderId === '',
        inBarOnPhone: true,
      }}
    >
      {(form) => (
        <PaperFields
          type={type}
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          refs={undefined}
          idPrefix={`paper-${type}-new`}
          orderNumber={textOf(order.data?.data.number)}
          needs={needs}
          bar={form.bar}
        />
      )}
    </PurchaseCreateDrawer>
  );
}

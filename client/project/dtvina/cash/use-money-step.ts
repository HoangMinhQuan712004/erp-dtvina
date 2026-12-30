import { useTranslation } from '@nocobase/i18n/client';
import { Banknote } from 'lucide-react';
import { useNavigate } from 'react-router';

import type { RecordStep } from '#components/record-page/record-page';
import { useListData } from '#hooks/use-list-data';

import { underTest } from '../../../../server/features/project.js';
import { textOf } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ISSUE_KEY, RECEIPT_KEY } from '../slip-paths.js';
import { moneyPath, owedPath, type Owed } from './model.js';
import { PAYMENT } from './paths.js';

/** A paper that moved something: before it nothing is owed, and a cancelled one owes nothing. */
const RUNNING: readonly unknown[] = [
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
];

const ORDERS: readonly string[] = ['salesOrder', 'purchaseOrder'];
/** The papers a person collects or pays from. */
const OWING: readonly string[] = [...ORDERS, ISSUE_KEY, RECEIPT_KEY];

/** What the paper owes, read again when money moves; nothing for a type or a status that owes nothing. */
export function useOwed(
  type: string,
  id: string,
  status: unknown,
): Owed | undefined {
  return useListData<{ data: Owed }>(owedPath(type, id), {
    active: OWING.includes(type) && RUNNING.includes(status),
    keepPreviousData: true,
    scopes: [`documents/${PAYMENT}`, `documents/${type}`],
  }).data?.data;
}

/**
 * "Thu tiền" or "Trả tiền" on a slip or an order that still owes for goods already moved, for who may. Money ahead of the goods is
 * the core's own entry under "Tạo" of an order. The core's record page asks this for the two orders
 * (`client/components/record-page/record-page.tsx`), the slips ask it themselves.
 */
export function useMoneyStep(owed: Owed | undefined): readonly RecordStep[] {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const side = owed?.side ?? 'collect';
  // An empty key asks nothing.
  const key = owed?.invoice ? PAYMENT : '';
  const create = useDocumentCan(key, 'create').can;
  const whole = useDocumentCan(key, side).can;
  const own = useDocumentCan(key, `${side}_create`).can;
  if (!owed?.invoice || !create || !(whole || own)) return [];
  return [
    {
      key: 'dtvMoney',
      label: t(`dtvCash.${side}`),
      icon: Banknote,
      onSelect: () => void navigate(moneyPath(owed)),
    },
  ];
}

type WithMoney = (steps: readonly RecordStep[]) => readonly RecordStep[];

function useOrderSteps(type: string, id: string, status: unknown): WithMoney {
  const owed = useOwed(ORDERS.includes(type) ? type : '', id, status);
  const money = useMoneyStep(owed);
  return (steps) => (money.length ? [...money, ...steps] : steps);
}

/** The steps of a record with that of money before the main one; those of any other type as they are. */
export const useStepsWithMoney: typeof useOrderSteps = underTest
  ? () => (steps) => steps
  : useOrderSteps;

type PaidOnOrder = (
  kind: string,
  record: Readonly<Record<string, unknown>>,
  ahead: number,
) => number;

function usePaid(...[kind, record, ahead]: Parameters<PaidOnOrder>): number {
  const type = kind === 'order' ? 'purchaseOrder' : '';
  return useOwed(type, textOf(record.id), record.status)?.paid ?? ahead;
}

/**
 * What was paid for a purchase order in all: ahead of the goods, and on its slips. The core's step of money counts the first only,
 * and a slip takes even that off the order (`client/pages/purchasing/view/purchase-view.tsx`).
 */
export const usePaidOnOrder: PaidOnOrder = underTest
  ? (_kind, _record, ahead) => ahead
  : usePaid;

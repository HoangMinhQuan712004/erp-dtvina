import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  PackageCheck,
  PackageMinus,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useRef, type ReactElement } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { createBody, textOf } from '../../catalogs/form-model.js';
import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { todayKey, WORK_ORDER_KEY } from '../work-order/model.js';
import type { CatalogDraft } from '../../catalogs/form-model.js';
import { restoreLines } from './restore-lines.js';
import { tickedOf, writeTicks } from './ticks.js';
import { KindTabs, OrderPicker } from './pickers.js';
import { firstPicks } from '../../../project/dtvina/work-order/first-picks.js';
import { useIssueNote } from '../../../project/dtvina/work-order/use-issue-note.js';
import { PaperFields } from './fields.js';
import {
  kindOf,
  newPaperPath,
  orderOfSource,
  PAPER_PATH,
  typeOfKind,
  workItemPath,
  type PaperKind,
  type PaperWork,
  type PaperType,
} from './model.js';

interface Defaults {
  readonly values: Readonly<Record<string, unknown>>;
  readonly rows: readonly Record<string, unknown>[];
  /** The work is someone else's (or not yet handed out). */
  readonly work?: PaperWork;
}

interface Overview {
  // The workshop setting "Ghi tiêu hao nguyên liệu".
  readonly materialConsumption?: boolean;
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

/** The lines a new paper writes: every named one, or of an issue the ticked ones. */
function writtenRows<
  T extends { readonly values: Readonly<Record<string, string>> },
>(rows: readonly T[], tickless: boolean, sendOn: boolean): T[] {
  const named = rows.filter((row) => Boolean(row.values.itemId));
  // A material that is gone from the workshop stands at 0: nothing of it is written.
  if (tickless) return named.filter((row) => Number(row.values.qty) > 0);
  return sendOn ? rows.filter((row) => row.values.picked === '1') : named;
}

/**
 * The page that makes a paper of a work order: a drawer over the paper's list, opened with `?source=workOrder:<id>` (and `&kind=` for
 * an additional issue or a return). The server says what the head and the rows start with (`paperDefaults`); the paper is saved
 * as a draft joined to the order (`sources`), so it counts in the order's chain once it is confirmed.
 */
export function PaperCreatePage(props: {
  readonly fixedType?: PaperType;
}): ReactElement {
  // Another order or another kind is another paper: the form starts again with that one's head and rows.
  const [params] = useSearchParams();
  return (
    <PaperCreate
      key={`${params.get('source') ?? ''} ${params.get('kind') ?? ''}`}
      {...props}
    />
  );
}

function PaperCreate({
  fixedType,
}: {
  /** A type that has one kind only (the consumption paper); the issue and the entry read `?kind=`. */
  readonly fixedType?: PaperType;
}): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const short = useFeatureOff('fullEntry');
  const orderId = orderOfSource(params.get('source'));
  const kind = kindOf(
    params.get('kind') ?? (fixedType === 'manufactureEntry' ? 'entry' : null),
  );
  const type = fixedType ?? typeOfKind(kind);
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = useVisibleDescription(type, described.data?.data);
  const defaults = useListData<{ data: Defaults }>(
    `manufacturing/workOrders/${encodeURIComponent(orderId)}/paperDefaults?kind=${type === 'manufactureConsumption' ? 'consumption' : kind}`,
    { active: orderId !== '' },
  );
  const order = useListData<{ data: { number?: string; status?: string } }>(
    `documents/${WORK_ORDER_KEY}/records/${encodeURIComponent(orderId)}`,
    { active: orderId !== '' },
  );
  const overview = useListData<{ data: Overview }>(
    `manufacturing/workOrders/${encodeURIComponent(orderId)}/overview`,
    {
      active:
        orderId !== '' &&
        (type === 'manufactureConsumption' ||
          kind === 'transfer' ||
          kind === 'additional'),
    },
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
  const { session } = useAuthentication();
  const api = useApiClient();
  const userId = session?.user.id ?? '';
  // The ticks of the draft being saved, kept under its id once it has one.
  const ticksRef = useRef<readonly string[]>(undefined);
  const allRef = useRef<CatalogDraft['lines']>(undefined);
  const consumptionOnly = type === 'manufactureConsumption';
  const found = defaults.data?.data;
  const refused = orderId === '' || defaults.error;
  const work = found?.work;
  const notMine = work?.may === false;
  const day = todayKey();
  // An order on hold takes no paper: said when the form opens, not at "Xác nhận".
  const paused = textOf(order.data?.data.status) === 'paused';
  // The setting turned off since the link was made: said here, not at "Xác nhận".
  const consumptionOff =
    consumptionOnly && overview.data?.data.materialConsumption === false;
  // Everything the order needs has gone out: an issue would be an empty table under a lit "Xác nhận".
  const allIssued =
    !consumptionOnly &&
    kind === 'transfer' &&
    Boolean(overview.data?.data.materials.length) &&
    overview.data!.data.materials.every(
      (row) => row.transferred >= row.required,
    );
  // Project edition: dtvina, what the warehouse does not hold, and when it comes.
  const waits = useIssueNote(
    type === 'manufactureTransfer' && kind !== 'return' ? orderId : '',
    order.data?.data.status,
  );
  const initial = found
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
      eyebrow={t(`manufacturingScreens.paper.title.${type}`)}
      title={title}
      description={description}
      // Project edition: dtvina, what the warehouse holds in full opens ticked.
      {...firstPicks(
        short &&
          type === 'manufactureTransfer' &&
          kind !== 'return' &&
          !refused,
        description,
        initial,
        overview.error ? [] : overview.data?.data.materials,
      )}
      headAction={
        short && type === 'manufactureTransfer'
          ? () => (
              <KindTabs
                kind={kind}
                orderId={orderId}
                onPick={(next) =>
                  void navigate(newPaperPath(next, orderId), { replace: true })
                }
              />
            )
          : undefined
      }
      note={waits}
      notice={
        paused ? (
          t('docs.errors.SOURCE_PAUSED', {
            number: textOf(order.data?.data.number),
          })
        ) : work ? (
          <span className='flex flex-wrap items-center gap-x-2'>
            <span>
              {t(
                work.holder
                  ? 'manufacturingScreens.paper.heldBy'
                  : 'manufacturingScreens.paper.notHandedOut',
                { name: work.holder },
              )}
            </span>
            {work.reassign ? (
              <Link
                className='inline-flex font-semibold underline underline-offset-4 pointer-coarse:min-h-11 pointer-coarse:items-center'
                to={workItemPath(work.reassign)}
              >
                {t('manufacturingScreens.paper.reassign')}
              </Link>
            ) : null}
          </span>
        ) : allIssued ? (
          t('manufacturingScreens.paper.allIssued')
        ) : consumptionOff ? (
          t('manufacturingScreens.paper.consumptionOff')
        ) : orderId === '' && !short ? (
          t('manufacturingScreens.paper.noOrder')
        ) : defaults.error ? (
          t('manufacturingScreens.paper.fromOrderFailed')
        ) : undefined
      }
      locked={notMine || paused}
      onCreated={(id) => {
        if (ticksRef.current) writeTicks(userId, id, ticksRef.current);
      }}
      onRefused={async (id) => {
        const lines = allRef.current;
        if (lines && description)
          await restoreLines(api, description, type, id, lines).catch(
            () => undefined,
          );
      }}
      emptyLines={
        short &&
        (kind === 'transfer' || kind === 'additional') &&
        type === 'manufactureTransfer'
          ? t('manufacturingShort.paper.nothing')
          : t('docs.errors.ACCOUNTING_MFG_PAPER_NO_ROWS')
      }
      body={(made, draft, sendOn) => {
        const issue =
          short && type === 'manufactureTransfer' && kind !== 'return';
        const named = (draft.lines.items ?? []).filter((row) =>
          Boolean(row.values.itemId),
        );
        ticksRef.current = issue ? tickedOf(named) : undefined;
        // Set only when "Xác nhận" leaves lines out: they come back if the server refuses.
        allRef.current =
          issue && sendOn && ticksRef.current!.length < named.length
            ? { ...draft.lines, items: named }
            : undefined;
        return {
          // The short form of an issue confirms only the lines ticked; a draft keeps them all, its ticks remembered (#308).
          ...(short && type !== 'manufactureEntry'
            ? createBody(description!, {
                ...draft,
                lines: {
                  ...draft.lines,
                  items: writtenRows(
                    draft.lines.items ?? [],
                    kind === 'return' || type === 'manufactureConsumption',
                    sendOn,
                  ),
                },
              })
            : made),
          ...(orderId
            ? { sources: [{ type: WORK_ORDER_KEY, id: orderId }] }
            : {}),
        };
      }}
      confirm={{
        label: t('manufacturingScreens.paper.confirm'),
        disabled:
          orderId === '' || consumptionOff || allIssued || notMine || paused,
        inBarOnPhone: true,
        inBar: short,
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
          orderPicker={
            short ? (
              <OrderPicker
                orderId={orderId}
                onPick={(next) =>
                  void navigate(
                    fixedType === 'manufactureConsumption'
                      ? `${PAPER_PATH[type]}/new?source=workOrder:${encodeURIComponent(next)}`
                      : newPaperPath(kind, next),
                    { replace: true },
                  )
                }
              />
            ) : undefined
          }
          bar={form.bar}
        />
      )}
    </PurchaseCreateDrawer>
  );
}

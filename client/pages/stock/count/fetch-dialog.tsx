import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { DocDialog, DocField } from '#components/document-form';
import { Switch } from '#components/ui/switch';
import { useFeatureOff } from '#lib/features';

import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogKey,
} from '../../catalogs/config.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { catalogModule } from '../../catalogs/modules.js';
import { useCatalogNoun } from '../../catalogs/noun.js';
import { COUNT_KEY, FETCH_LIMIT } from '../voucher-config.js';
import type { FetchedRow } from './model.js';

export interface FetchAnswer {
  readonly rows: readonly FetchedRow[];
  readonly truncated: boolean;
  readonly drafts: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly type: string;
  }[];
}

/** One catalog box of the dialog: a picker whose empty value says what "nothing chosen" means ("Mọi nhóm"). */
function PickField({
  label,
  target,
  source,
  value,
  onChange,
  empty,
  id,
}: {
  readonly label: string;
  readonly target: CatalogKey;
  readonly source: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly empty: string;
  readonly id: string;
}): ReactElement {
  const noun = useCatalogNoun();
  return (
    <DocField label={label} htmlFor={id}>
      <LinkPicker
        target={target}
        id={id}
        label={label}
        noun={noun(target)}
        source={source}
        value={value || null}
        onChange={(next) => onChange(next ?? '')}
        icon={CATALOG_ICONS[target]}
        tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
        clearable
        emptyText={empty}
        noCreate
      />
    </DocField>
  );
}

/**
 * "Lấy hàng từ kho" (docs/design/kho-ui.md, mục 2, bước 2): the warehouse, the group, one item, and whether to skip the items that are out
 * of stock. The button says how many items it brings ("Lấy 52 mặt hàng"), read from the server as the choice changes; what a count already
 * holds keeps its counted figure.
 */
export function FetchDialog({
  open,
  warehouse: initialWarehouse,
  held,
  onClose,
  onFetched,
}: {
  readonly open: boolean;
  readonly warehouse: string;
  /** How many lines the count already holds for the pair the fetch would bring (kept with their counted figure). */
  readonly held: (rows: readonly FetchedRow[]) => number;
  readonly onClose: () => void;
  readonly onFetched: (warehouse: string, answer: FetchAnswer) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const noGroups = useFeatureOff('itemGroup');
  const [warehouse, setWarehouse] = useState(initialWarehouse);
  const [itemGroup, setItemGroup] = useState('');
  const [item, setItem] = useState('');
  const [skipZero, setSkipZero] = useState(true);
  const [answer, setAnswer] = useState<FetchAnswer>();
  const [failed, setFailed] = useState(false);
  const latestRef = useRef(0);

  useEffect(() => {
    if (!open || !warehouse) return;
    const serial = ++latestRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setAnswer(undefined);
      setFailed(false);
      void api
        .request<{ data: FetchAnswer }>({
          path: 'stock/reconciliations/fetch',
          method: 'POST',
          json: {
            warehouse,
            itemGroup: itemGroup || null,
            ...(item ? { items: [item] } : {}),
            skipZero,
          },
          signal: controller.signal,
        })
        .then(({ data }) => {
          if (latestRef.current === serial) setAnswer(data);
        })
        .catch(() => {
          if (latestRef.current === serial) setFailed(true);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, open, warehouse, itemGroup, item, skipZero]);

  // The short form says nothing the four fields do not say (mau-phieu).
  const short = useFeatureOff('fullEntry');
  const count = answer?.rows.length ?? 0;
  const kept = answer ? held(answer.rows) : 0;
  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='md'
      title={t('stockScreens.count.fetch.title')}
      note={
        answer?.truncated ? (
          <span className='text-destructive'>
            {t('stockScreens.count.fetch.truncated', { count: FETCH_LIMIT })}
          </span>
        ) : undefined
      }
      primary={{
        label: answer
          ? t('stockScreens.count.fetch.submit', { count })
          : t('stockScreens.count.fetch.submitBlank'),
        disabled: !answer || count === 0,
        onSelect: () => {
          if (answer) onFetched(warehouse, answer);
        },
      }}
    >
      {short ? null : (
        <p className='text-13 text-muted-foreground'>
          {t('stockScreens.count.fetch.text')}
        </p>
      )}
      <div className='mt-3 grid gap-3'>
        <PickField
          id='fetch-warehouse'
          label={t('stockScreens.count.fetch.warehouse')}
          target='warehouse'
          source={`documents/${COUNT_KEY}/options/setWarehouse`}
          value={warehouse}
          onChange={setWarehouse}
          empty={t('stockScreens.count.fetch.pickWarehouse')}
        />
        {noGroups ? null : (
          <PickField
            id='fetch-group'
            label={t('stockScreens.count.fetch.group')}
            target='itemGroup'
            source='documents/item/options/itemGroup'
            value={itemGroup}
            onChange={setItemGroup}
            empty={t('stockScreens.count.fetch.anyGroup')}
          />
        )}
        <PickField
          id='fetch-item'
          label={t('stockScreens.count.fetch.item')}
          target='item'
          source={`documents/${COUNT_KEY}/options/items.itemCode`}
          value={item}
          onChange={setItem}
          empty={t('stockScreens.count.fetch.anyItem')}
        />
        <label className='flex min-h-8 items-center gap-2 text-13 pointer-coarse:min-h-11'>
          <Switch checked={skipZero} onCheckedChange={setSkipZero} />
          {t('stockScreens.count.fetch.skipZero')}
        </label>
        <p
          role='status'
          className='rounded-lg border bg-muted/40 px-3 py-2 text-13 text-muted-foreground'
        >
          {failed
            ? t('stockScreens.count.fetch.failed')
            : !warehouse
              ? t('stockScreens.count.fetch.needWarehouse')
              : !answer
                ? t('stockScreens.count.fetch.loading')
                : t('stockScreens.count.fetch.preview', { count, kept })}
        </p>
      </div>
    </DocDialog>
  );
}

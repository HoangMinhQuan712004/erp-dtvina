import { createUuid, useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import type {
  ModelPriceInput,
  PricesAnswer,
} from '@nocobase/app-plugin-agents/shared/reports';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';

import { ConfirmAction } from '../shared.js';
import { AiSheet, AiSheetFrame } from './ai-sheet.js';
import { LoadError } from './bits.js';
import { toolTitle } from './model.js';
import { forgetAi, useLoad } from './use-load.js';

/** The price book in a drawer (docs/design/lam-lai-ai-2.md, mục 7.2): the whole book is replaced on save, after a confirm. */
export function PricesSheet({
  open,
  canManage,
  onClose,
  onSaved,
}: {
  readonly open: boolean;
  readonly canManage: boolean;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement {
  return (
    <AiSheet open={open} onClose={onClose} testId='ai-prices-sheet'>
      {open ? (
        <PricesBody canManage={canManage} onClose={onClose} onSaved={onSaved} />
      ) : null}
    </AiSheet>
  );
}

interface Line {
  readonly id: string;
  readonly tool: string;
  readonly modelService: string | null;
  readonly model: string;
  readonly inputPerM: string;
  readonly outputPerM: string;
  readonly currency: string;
}

function PricesBody({
  canManage,
  onClose,
  onSaved,
}: {
  readonly canManage: boolean;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const book = useLoad<PricesAnswer>('ai:prices', () => api.prices());
  const [lines, setLines] = useState<readonly Line[] | null>(null);
  const [plans, setPlans] = useState<readonly string[] | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const data = book.data;
  const shown: readonly Line[] =
    lines ??
    (data
      ? data.items.map((price) => ({
          id: price.id,
          tool: price.tool,
          modelService: price.modelService,
          model: price.model,
          inputPerM: String(price.inputPerM),
          outputPerM: String(price.outputPerM),
          currency: price.currency,
        }))
      : []);
  const subscriptions = plans ?? data?.subscriptions ?? [];
  const tools = data
    ? [
        ...new Set([
          ...data.seen.map((seen) => seen.tool),
          ...data.subscriptions,
        ]),
      ]
    : [];
  const unpriced = data
    ? data.seen.filter(
        (seen) =>
          !subscriptions.includes(seen.tool) &&
          !shown.some(
            (line) => line.tool === seen.tool && line.model === seen.model,
          ),
      )
    : [];
  const bad = (value: string) => value === '' || !(Number(value) >= 0);
  const invalid = shown.some(
    (line) =>
      line.model.trim() === '' || bad(line.inputPerM) || bad(line.outputPerM),
  );
  const dirty = lines !== null || plans !== null;
  const patch = (index: number, change: Partial<Line>) =>
    setLines(
      shown.map((line, at) => (at === index ? { ...line, ...change } : line)),
    );

  const save = async () => {
    setBusy(true);
    try {
      const prices: ModelPriceInput[] = shown.map((line) => ({
        tool: line.tool,
        modelService: line.modelService,
        model: line.model.trim(),
        inputPerM: Number(line.inputPerM),
        outputPerM: Number(line.outputPerM),
        currency: line.currency || 'USD',
      }));
      await api.savePrices({ prices, subscriptions });
      toaster.show({ type: 'success', title: t('aiDesk.prices.saved') });
      forgetAi('ai:');
      setAsk(false);
      onSaved();
      onClose();
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.prices.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AiSheetFrame
      title={t('aiDesk.prices.title')}
      onClose={onClose}
      footer={
        <>
          <Button variant='outline' onClick={onClose}>
            {t('aiDesk.cancel')}
          </Button>
          {canManage ? (
            <PendingButton
              type='button'
              busy={busy}
              disabled={!dirty}
              onClick={() => {
                setSubmitted(true);
                if (!invalid) setAsk(true);
              }}
            >
              {t('aiDesk.save')}
            </PendingButton>
          ) : null}
        </>
      }
    >
      <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 pb-6'>
        {book.error ? (
          <LoadError error={book.error} retry={book.reload} />
        ) : null}
        {!data && !book.error ? <Skeleton className='h-40' /> : null}
        {data ? (
          <>
            {tools.length > 0 ? (
              <ul className='flex flex-col divide-y rounded-lg border'>
                {tools.map((tool) => (
                  <li key={tool} className='flex items-center gap-3 px-3 py-2'>
                    <span className='min-w-0 flex-1'>{toolTitle(tool)}</span>
                    <span className='text-sm text-muted-foreground'>
                      {t('aiDesk.prices.plan')}
                    </span>
                    <Switch
                      checked={subscriptions.includes(tool)}
                      disabled={!canManage}
                      aria-label={t('aiDesk.prices.planFor', {
                        tool: toolTitle(tool),
                      })}
                      onCheckedChange={(on) =>
                        setPlans(
                          on
                            ? [...subscriptions, tool]
                            : subscriptions.filter((item) => item !== tool),
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {unpriced.length > 0 && canManage ? (
              <div className='flex flex-wrap gap-2'>
                {unpriced.map((seen) => (
                  <Button
                    key={`${seen.tool}:${seen.model}`}
                    variant='outline'
                    size='sm'
                    onClick={() =>
                      setLines([
                        ...shown,
                        {
                          id: createUuid(),
                          tool: seen.tool,
                          modelService: null,
                          model: seen.model,
                          inputPerM: '',
                          outputPerM: '',
                          currency: 'USD',
                        },
                      ])
                    }
                  >
                    {t('aiDesk.prices.addFor', { model: seen.model })}
                  </Button>
                ))}
              </div>
            ) : null}
            {shown.length === 0 ? (
              <p className='text-sm'>{t('aiDesk.prices.none')}</p>
            ) : (
              <ul className='flex flex-col gap-3'>
                {shown.map((line, index) => (
                  <li
                    key={line.id}
                    className='flex flex-col gap-2 rounded-lg border p-3'
                  >
                    <div className='flex items-center gap-2'>
                      <span className='min-w-0 flex-1 truncate font-mono text-sm'>
                        {line.model || t('aiDesk.prices.newModel')}
                      </span>
                      <span className='text-sm text-muted-foreground'>
                        {toolTitle(line.tool)}
                      </span>
                      {canManage ? (
                        <Button
                          variant='ghost'
                          size='sm'
                          aria-label={t('aiDesk.prices.remove', {
                            model: line.model,
                          })}
                          onClick={() =>
                            setLines(shown.filter((_, at) => at !== index))
                          }
                        >
                          ×
                        </Button>
                      ) : null}
                    </div>
                    <div className='flex flex-wrap gap-3'>
                      {(['inputPerM', 'outputPerM'] as const).map((field) => (
                        <label
                          key={field}
                          className='flex flex-col gap-1 text-xs text-muted-foreground'
                        >
                          {t(`aiDesk.prices.${field}`, {
                            currency: line.currency,
                          })}
                          <Input
                            type='number'
                            min={0}
                            step='any'
                            className='h-8 w-28 text-sm text-foreground'
                            value={line[field]}
                            disabled={!canManage}
                            aria-invalid={submitted && bad(line[field])}
                            onChange={(event) =>
                              patch(index, { [field]: event.target.value })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    {submitted &&
                    (bad(line.inputPerM) || bad(line.outputPerM)) ? (
                      <p className='text-sm text-destructive'>
                        {t('aiDesk.prices.invalid')}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </div>
      <ConfirmAction
        open={ask}
        title={t('aiDesk.prices.confirm.title')}
        description={t('aiDesk.prices.confirm.body')}
        confirmLabel={t('aiDesk.prices.confirm.button')}
        busy={busy}
        destructive={false}
        onCancel={() => setAsk(false)}
        onConfirm={() => void save()}
      />
    </AiSheetFrame>
  );
}

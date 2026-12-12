import { useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import type {
  ModelInput,
  ModelKind,
  ModelProviderOption,
  ModelServiceView,
} from '@nocobase/app-plugin-agents/shared/models';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Switch } from '#components/ui/switch';

import { ConfirmAction } from '../shared.js';
import { AiSheet, AiSheetFrame } from './ai-sheet.js';

/** `undefined` closed, `'new'` a new service, a service to edit. */
export type ServiceTarget = ModelServiceView | 'new' | undefined;

export function ServiceSheet({
  target,
  providers,
  onClose,
  onChanged,
}: {
  readonly target: ServiceTarget;
  readonly providers: readonly ModelProviderOption[];
  readonly onClose: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  return (
    <AiSheet
      open={target !== undefined}
      onClose={onClose}
      testId='ai-service-sheet'
    >
      {target ? (
        <ServiceBody
          key={target === 'new' ? 'new' : target.name}
          target={target}
          providers={providers}
          onClose={onClose}
          onChanged={onChanged}
        />
      ) : null}
    </AiSheet>
  );
}

function ServiceBody({
  target,
  providers,
  onClose,
  onChanged,
}: {
  readonly target: ModelServiceView | 'new';
  readonly providers: readonly ModelProviderOption[];
  readonly onClose: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const saved = target === 'new' ? null : target;
  const [title, setTitle] = useState(saved?.title ?? '');
  const [provider, setProvider] = useState<string>(
    saved?.provider ?? providers[0]?.name ?? 'openai',
  );
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? '');
  const [ownUrl, setOwnUrl] = useState(Boolean(saved?.baseUrl));
  const [apiKey, setApiKey] = useState('');
  const [enabled, setEnabled] = useState(saved?.enabled ?? true);
  const [models, setModels] = useState<readonly ModelInput[]>(
    saved?.models.map((model) => ({
      value: model.value,
      label: model.label,
      kind: model.kind,
      dimensions: model.dimensions,
    })) ?? [],
  );
  const [newModel, setNewModel] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [found, setFound] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [dirty, setDirty] = useState(target === 'new');
  const option = providers.find((item) => item.name === provider);
  const urlRequired = option?.defaultBaseUrl === null;
  const showUrl = urlRequired || ownUrl;
  const keyMissing =
    target === 'new' && Boolean(option?.keyRequired) && apiKey.trim() === '';
  const titleBad = title.trim() === '';
  const urlBad = showUrl && urlRequired && baseUrl.trim() === '';
  const touch =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setFound(null);
    };

  const connection = () => ({
    ...(saved ? { service: saved.name } : {}),
    provider,
    baseUrl: showUrl && baseUrl.trim() ? baseUrl.trim() : null,
    ...(apiKey ? { apiKey } : {}),
  });

  const discover = async () => {
    setBusy(true);
    try {
      const answer = await api.providerModels(connection());
      if (!answer.ok) {
        setFound(answer.message);
        return;
      }
      const have = new Set(models.map((model) => model.value));
      const added = answer.items.filter((item) => !have.has(item.id));
      setModels([
        ...models,
        ...added.map((item) => ({ value: item.id, kind: item.kind })),
      ]);
      setDirty(true);
      setFound(t('aiDesk.services.found', { count: added.length }));
    } catch {
      setFound(t('aiDesk.services.checkFailed'));
    } finally {
      setBusy(false);
    }
  };

  const test = async (model: ModelInput) => {
    setChecking(model.value);
    try {
      const answer = await api.checkConnection({
        ...connection(),
        model: model.value,
        kind: model.kind ?? 'chat',
      });
      setChecked({ ...checked, [model.value]: answer.ok });
      toaster.show({
        type: answer.ok ? 'success' : 'error',
        title: answer.ok
          ? t('aiDesk.services.modelOk', { model: model.value })
          : (answer.message ?? t('aiDesk.services.checkFailed')),
      });
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.services.checkFailed') });
    } finally {
      setChecking(null);
    }
  };

  const addModel = () => {
    const value = newModel.trim();
    if (!value || models.some((model) => model.value === value)) return;
    setModels([...models, { value, kind: 'chat' }]);
    setNewModel('');
    setDirty(true);
  };

  const save = async () => {
    setSubmitted(true);
    if (titleBad || urlBad || keyMissing) return;
    setBusy(true);
    try {
      if (saved)
        await api.updateService(saved.name, {
          title: title.trim(),
          baseUrl: showUrl && baseUrl.trim() ? baseUrl.trim() : null,
          ...(apiKey ? { apiKey } : {}),
          models,
          enabled,
        });
      else
        await api.createService({
          title: title.trim(),
          provider,
          baseUrl: showUrl && baseUrl.trim() ? baseUrl.trim() : null,
          ...(apiKey ? { apiKey } : {}),
          models,
          enabled,
        });
      toaster.show({ type: 'success', title: t('aiDesk.services.saved') });
      onChanged();
      onClose();
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.services.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!saved) return;
    setBusy(true);
    try {
      await api.deleteService(saved.name);
      toaster.show({ type: 'success', title: t('aiDesk.services.deleted') });
      setAsk(false);
      onChanged();
      onClose();
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.services.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AiSheetFrame
      title={saved ? saved.title : t('aiDesk.services.add')}
      onClose={onClose}
      footer={
        <>
          <Button variant='outline' onClick={onClose}>
            {t('aiDesk.cancel')}
          </Button>
          <PendingButton
            type='button'
            busy={busy}
            disabled={!dirty}
            onClick={() => void save()}
          >
            {t('aiDesk.save')}
          </PendingButton>
        </>
      }
    >
      <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 pb-6'>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='ai-service-title'>{t('aiDesk.services.name')}</Label>
          <Input
            id='ai-service-title'
            value={title}
            aria-invalid={submitted && titleBad}
            onChange={(event) => touch(setTitle)(event.target.value)}
          />
          {submitted && titleBad ? (
            <p className='text-sm text-destructive'>
              {t('aiDesk.services.nameRequired')}
            </p>
          ) : null}
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label>{t('aiDesk.services.provider')}</Label>
          <Select
            items={providers.map((item) => ({
              value: item.name,
              label: item.title,
            }))}
            value={provider}
            disabled={saved !== null}
            onValueChange={(next) => next && touch(setProvider)(String(next))}
          >
            <SelectTrigger
              className='w-full'
              aria-label={t('aiDesk.services.provider')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {providers.map((item) => (
                <SelectItem key={item.name} value={item.name}>
                  {item.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='ai-service-key'>{t('aiDesk.services.key')}</Label>
          <Input
            id='ai-service-key'
            type='password'
            autoComplete='off'
            value={apiKey}
            aria-invalid={submitted && keyMissing}
            placeholder={saved?.apiKeySet ? t('aiDesk.services.keySet') : ''}
            onChange={(event) => touch(setApiKey)(event.target.value)}
          />
          {submitted && keyMissing ? (
            <p className='text-sm text-destructive'>
              {t('aiDesk.services.keyRequired')}
            </p>
          ) : null}
        </div>
        {urlRequired ? null : (
          <Label className='justify-between font-medium'>
            {t('aiDesk.services.ownUrl')}
            <Switch checked={ownUrl} onCheckedChange={touch(setOwnUrl)} />
          </Label>
        )}
        {showUrl ? (
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='ai-service-url'>{t('aiDesk.services.url')}</Label>
            <Input
              id='ai-service-url'
              value={baseUrl}
              inputMode='url'
              placeholder='https://'
              aria-invalid={submitted && urlBad}
              onChange={(event) => touch(setBaseUrl)(event.target.value)}
            />
            {submitted && urlBad ? (
              <p className='text-sm text-destructive'>
                {t('aiDesk.services.urlRequired')}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className='flex flex-col gap-2'>
          <div className='flex items-center gap-2'>
            <Label className='flex-1'>{t('aiDesk.services.models')}</Label>
            <PendingButton
              type='button'
              variant='outline'
              size='sm'
              busy={busy}
              onClick={() => void discover()}
            >
              {t('aiDesk.services.discover')}
            </PendingButton>
          </div>
          {found ? <p className='text-sm'>{found}</p> : null}
          {models.length > 0 ? (
            <ul className='flex flex-col divide-y rounded-lg border'>
              {models.map((model) => (
                <li
                  key={model.value}
                  className='flex flex-wrap items-center gap-2 px-3 py-2'
                >
                  <span className='min-w-0 basis-full truncate font-mono text-sm sm:basis-0 sm:flex-1'>
                    {model.value}
                  </span>
                  {option && option.kinds.length > 1 ? (
                    <Select
                      items={option.kinds.map((kind) => ({
                        value: kind,
                        label: t(`aiDesk.services.kind.${kind}`),
                      }))}
                      value={model.kind ?? 'chat'}
                      onValueChange={(next) => {
                        if (!next) return;
                        setModels(
                          models.map((item) =>
                            item.value === model.value
                              ? { ...item, kind: String(next) as ModelKind }
                              : item,
                          ),
                        );
                        setDirty(true);
                      }}
                    >
                      <SelectTrigger
                        size='sm'
                        className='w-28'
                        aria-label={t('aiDesk.services.kindOf', {
                          model: model.value,
                        })}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {option.kinds.map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {t(`aiDesk.services.kind.${kind}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                  <PendingButton
                    type='button'
                    variant='outline'
                    size='sm'
                    busy={checking === model.value}
                    onClick={() => void test(model)}
                  >
                    {checked[model.value] === undefined
                      ? t('aiDesk.services.test')
                      : checked[model.value]
                        ? t('aiDesk.services.testOk')
                        : t('aiDesk.services.testBad')}
                  </PendingButton>
                  <Button
                    variant='ghost'
                    size='sm'
                    aria-label={t('aiDesk.services.removeModel', {
                      model: model.value,
                    })}
                    onClick={() => {
                      setModels(
                        models.filter((item) => item.value !== model.value),
                      );
                      setDirty(true);
                    }}
                  >
                    ×
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className='flex gap-2'>
            <Input
              value={newModel}
              placeholder={t('aiDesk.services.modelId')}
              aria-label={t('aiDesk.services.modelId')}
              onChange={(event) => setNewModel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addModel();
                }
              }}
            />
            <Button
              variant='outline'
              onClick={addModel}
              disabled={!newModel.trim()}
            >
              {t('aiDesk.services.addModel')}
            </Button>
          </div>
        </div>
        <Label className='justify-between font-medium'>
          {t('aiDesk.services.enabled')}
          <Switch checked={enabled} onCheckedChange={touch(setEnabled)} />
        </Label>
        {saved ? (
          <Button
            variant='outline'
            className='self-start'
            onClick={() => setAsk(true)}
          >
            {t('aiDesk.services.delete')}
          </Button>
        ) : null}
      </div>
      <ConfirmAction
        open={ask}
        title={t('aiDesk.services.confirm.title')}
        description={t('aiDesk.services.confirm.body')}
        confirmLabel={t('aiDesk.services.confirm.button')}
        busy={busy}
        destructive
        onCancel={() => setAsk(false)}
        onConfirm={() => void remove()}
      />
    </AiSheetFrame>
  );
}

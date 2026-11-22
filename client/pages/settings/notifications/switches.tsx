import {
  SubmissionController,
  useApiClient,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { ConfirmAction } from '../shared.js';
import {
  isLastEffective,
  paths,
  reasonOf,
  statusOf,
  textOf,
  withSwitch,
  type Channel,
  type ChannelKey,
  type Scenario,
} from './model.js';

const UNDO_MS = 6000;

export interface ScenarioSwitches {
  /** Cells (`scenarioId:channel`) whose change is being saved. */
  readonly busy: ReadonlySet<string>;
  /** Asks first when the change turns off the scenario's last channel that still sends. */
  readonly change: (
    scenario: Scenario,
    channel: ChannelKey,
    enabled: boolean,
  ) => void;
  /** The confirmation, rendered once by the page that owns the switches. */
  readonly dialog: ReactElement;
}

export const cellKey = (id: string, channel: ChannelKey) => `${id}:${channel}`;

/**
 * The matrix's and the drawer's switches (docs/design/notification-settings.md, "Tab Loại thông báo"): a change shows
 * at once and saves at once with its own `Idempotency-Key`, then a toast names it with "Undo" for a few seconds; a
 * refused change puts the switch back and says why. Each cell has its own submission controller, so two cells save
 * side by side while one cell never sends twice. After an answer that leaves the outcome unknown (no response, a 5xx)
 * the list is read again, which is the authoritative state, and the cell's controller is dropped: setting a switch to
 * a value is the same request however often it runs.
 */
export function useScenarioSwitches({
  items,
  setItems,
  channels,
  reload,
}: {
  readonly items: readonly Scenario[] | undefined;
  readonly setItems: (
    next: (old: readonly Scenario[]) => readonly Scenario[],
  ) => void;
  readonly channels: readonly Channel[] | undefined;
  readonly reload: () => void;
}): ScenarioSwitches {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const controllersRef = useRef(new Map<string, SubmissionController>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [asking, setAsking] = useState<{
    readonly scenario: Scenario;
    readonly channel: ChannelKey;
  } | null>(null);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  // Undo runs `save` from a toast raised by `save` itself.
  const saveRef =
    useRef<
      (
        scenario: Scenario,
        channel: ChannelKey,
        enabled: boolean,
        undoing: boolean,
      ) => Promise<void>
    >(undefined);

  const replace = useCallback(
    (scenario: Scenario) =>
      setItems((old) =>
        old.map((item) => (item.id === scenario.id ? scenario : item)),
      ),
    [setItems],
  );

  const save = useCallback(
    async (
      scenario: Scenario,
      channel: ChannelKey,
      enabled: boolean,
      undoing: boolean,
    ): Promise<void> => {
      const key = cellKey(scenario.id, channel);
      const global = channels?.find((item) => item.channel === channel);
      const before =
        itemsRef.current?.find((item) => item.id === scenario.id) ?? scenario;
      let controller = controllersRef.current.get(key);
      if (!controller) {
        controller = new SubmissionController();
        controllersRef.current.set(key, controller);
      }
      setBusy((old) => new Set(old).add(key));
      replace(withSwitch(before, channel, enabled, global));
      const name = textOf(t, scenario.name);
      const channelName = t(`notificationSettings.channel.${channel}`);
      try {
        const saved = await controller.run(
          { id: scenario.id, channel, enabled },
          (idempotencyKey, signal) =>
            api
              .request<{ data: Scenario }>({
                path: paths.scenarioChannel(scenario.id, channel),
                method: 'PUT',
                headers: { 'Idempotency-Key': idempotencyKey },
                json: { enabled },
                signal,
              })
              .then(({ data }) => data),
        );
        if (!saved) return;
        replace(saved);
        toaster.show({
          type: 'success',
          title: undoing
            ? t('notificationSettings.switch.undone')
            : t(
                enabled
                  ? 'notificationSettings.switch.turnedOn'
                  : 'notificationSettings.switch.turnedOff',
                { channel: channelName, name },
              ),
          duration: undoing ? undefined : UNDO_MS,
          action: undoing
            ? undefined
            : {
                label: t('notificationSettings.switch.undo'),
                onClick: () =>
                  void saveRef.current?.(saved, channel, !enabled, true),
              },
        });
      } catch (error) {
        replace(before);
        const reason = reasonOf(error);
        const status = statusOf(error);
        toaster.show({
          type: 'error',
          title:
            reason === 'CHANNEL_REQUIRED'
              ? t('notificationSettings.switch.required', {
                  channel: channelName,
                })
              : reason === 'CHANNEL_NOT_SUPPORTED'
                ? t('notificationSettings.switch.unsupported')
                : reason === 'SCENARIO_NOT_FOUND'
                  ? t('notificationSettings.switch.missing')
                  : status === 403
                    ? t('notificationSettings.switch.denied')
                    : t('notificationSettings.switch.failed', {
                        channel: channelName,
                        name,
                      }),
        });
        if (status === undefined || status >= 500 || status === 404) {
          controllersRef.current.delete(key);
          reload();
        }
      } finally {
        setBusy((old) => {
          const next = new Set(old);
          next.delete(key);
          return next;
        });
      }
    },
    [api, channels, reload, replace, t, toaster],
  );

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const change = useCallback(
    (scenario: Scenario, channel: ChannelKey, enabled: boolean) => {
      if (!enabled && isLastEffective(scenario, channel)) {
        setAsking({ scenario, channel });
        return;
      }
      void save(scenario, channel, enabled, false);
    },
    [save],
  );

  const group = asking?.scenario.group;
  // Stable between renders, like `busy` and `change`: the matrix's rows and the drawer's outlet compare it.
  const dialog = useMemo(
    () => (
      <ConfirmAction
        open={asking !== null}
        busy={false}
        title={t('notificationSettings.switch.lastTitle', {
          channel: asking
            ? t(`notificationSettings.channel.${asking.channel}`)
            : '',
          name: asking ? textOf(t, asking.scenario.name) : '',
        })}
        description={
          <div className='grid gap-2'>
            <p>{t('notificationSettings.switch.lastDescription')}</p>
            {group === 'approval' || group === 'assignment' ? (
              <p>{t('notificationSettings.switch.lastWorkStays')}</p>
            ) : null}
          </div>
        }
        confirmLabel={t('notificationSettings.switch.lastConfirm')}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking) void save(asking.scenario, asking.channel, false, false);
          setAsking(null);
        }}
      />
    ),
    [asking, group, save, t],
  );

  return useMemo(() => ({ busy, change, dialog }), [busy, change, dialog]);
}

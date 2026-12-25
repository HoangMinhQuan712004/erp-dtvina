import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useNamespace, useTranslation } from '@nocobase/i18n/client';
import { useCallback, useMemo } from 'react';

import type { Tone } from '#components/tone';
import { unitToneOf } from '#components/unit-tone';

import { useSettingsData } from '../hooks.js';

import {
  SETTINGS_SUBSYSTEM,
  type AuditEvent,
  type AuditModule,
  type AuditResult,
} from './model.js';
import { useFeatureOff } from '#lib/features';
import { PLACE_WITHOUT_BOOKS, TYPE_TITLE_KEYS } from './detail-keys.js';

export const RESULT_TONE: Record<
  AuditResult,
  'success' | 'warning' | 'danger'
> = {
  success: 'success',
  denied: 'danger',
  error: 'warning',
};

const KEPT = new WeakMap<object, Map<string, Map<string, string | null>>>();

/** The answers `known` has found for one `t` in one namespace. */
function keptAnswers(
  t: object,
  namespace: string | undefined,
): Map<string, string | null> {
  let byNamespace = KEPT.get(t);
  if (!byNamespace)
    KEPT.set(t, (byNamespace = new Map<string, Map<string, string | null>>()));
  const key = namespace ?? '';
  let answers = byNamespace.get(key);
  if (!answers)
    byNamespace.set(key, (answers = new Map<string, string | null>()));
  return answers;
}

/** The readable names of the codes an audit row stores; an unknown code reads as itself. */
/**
 * The name of an object as a person reads it. Some writers leave a code in the label: a document type key
 * (`processPaymentReconciliation`, `salesInvoice: Luồng mặc định`, `purchaseInvoice-20261211-2135.xlsx`) and a numbering
 * pattern (`DTTD-{YYYY}-{#####}`). The type key takes the type's own name (`nameOf` answers null for a code it does not
 * know) and the pattern shows a sample number, here, where every row's label is built, so no module has to remember to
 * do it (docs/design/soat-phien-truoc-lam.md).
 */
export function readableObjectLabel(
  raw: string,
  nameOf: (code: string) => string | null,
  now: Date = new Date(),
): string {
  // A notification type id with its channel ("erp2.approval.assigned › inbox"): the dotted id is a code, the channel has a name.
  const scenario = /^[a-z][\w-]*(?:\.[\w-]+)+ › (\w+)$/u.exec(raw);
  if (scenario) return nameOf(`channel:${scenario[1]}`) ?? scenario[1];
  let text = raw;
  const head = /^([A-Za-z][A-Za-z0-9]*)(\s?:\s)(.+)$/u.exec(raw);
  const file = /^([A-Za-z][A-Za-z0-9]*)(-\d{8}-\d{4}\.\w+)$/u.exec(raw);
  if (head && nameOf(head[1])) text = `${nameOf(head[1])}: ${head[3]}`;
  else if (file && nameOf(file[1])) text = `${nameOf(file[1])}${file[2]}`;
  else if (/^[A-Za-z][A-Za-z0-9]*$/u.test(raw) && nameOf(raw))
    text = nameOf(raw)!;
  return text
    .replace(/\{(#+)\}/gu, (_, hashes: string) =>
      '1'.padStart(hashes.length, '0'),
    )
    .replace(/\{YYYY\}/gu, String(now.getFullYear()))
    .replace(/\{YY\}/gu, String(now.getFullYear()).slice(-2))
    .replace(/\{MM\}/gu, String(now.getMonth() + 1).padStart(2, '0'))
    .replace(/\{DD\}/gu, String(now.getDate()).padStart(2, '0'));
}

export function useAuditLabels() {
  const { t, i18n } = useTranslation();
  // `exists` looks in the namespace the page is rendered in, the one `t` resolves against.
  const namespace = useNamespace();
  const language = i18n.language;
  const booksOff = useFeatureOff('accounting');
  // Date before time in every language (vi-VN would otherwise put the time first), the full year, seconds kept.
  const format = useMemo(() => {
    const date = new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const clock = new Intl.DateTimeFormat(language, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    return {
      format: (value: Date) => `${date.format(value)} ${clock.format(value)}`,
      date: (value: Date) => date.format(value),
      clock: (value: Date) => clock.format(value),
    };
  }, [language]);
  // Codes come from every module that writes the trail, including ones added later: a code without a translation
  // reads as itself rather than as a missing key.
  // perf-client5: a page of 100 rows asks the same few dozen keys 300 times (an action, an object type, a module);
  // `i18n.exists` plus `t` walk the resource tree each time (~140 ms per page at CPU x1). The answers are kept per `t`
  // and namespace (a new `t` comes with a language or a resource change), so a translation that arrives later is seen.
  const known = useCallback(
    (key: string, code: string) => {
      const kept = keptAnswers(t, namespace);
      let text = kept.get(key);
      if (text === undefined) {
        text = i18n.exists(key, namespace ? { ns: namespace } : undefined)
          ? t(key)
          : null;
        kept.set(key, text);
      }
      return text ?? code;
    },
    [i18n, namespace, t],
  );
  const action = useCallback(
    (code: string) => known(`audit.actions.${code}`, code),
    [known],
  );
  // A catalog or a document type is named where its page names it (`catalogs.types.customer`,
  // `accounting.journalEntry.title`), so a row never reads as the raw code (`journalEntry`) in Vietnamese.
  const objectType = useCallback(
    (code: string) =>
      known(
        `audit.objectTypes.${code}`,
        known(
          `catalogs.types.${code}`,
          known(
            `accounting.${code}.title`,
            known(TYPE_TITLE_KEYS[code] ?? '', code),
          ),
        ),
      ),
    [known],
  );
  /**
   * The name of the object as a person reads it. Some writers leave a code in the label: a document type key
   * (`processPaymentReconciliation`, `salesInvoice: Luồng mặc định`, `purchaseInvoice-20261211-2135.xlsx`) and a numbering
   * pattern (`DTTD-{YYYY}-{#####}`). The type key takes the type's own name and the pattern shows a sample number, here,
   * where every row's label is built, so no module has to remember to do it (docs/design/soat-phien-truoc-lam.md).
   */
  const objectLabel = useCallback(
    (event: AuditEvent): string | null => {
      // A deleted record without a number (a catalog's) keeps its name in what was deleted.
      const gone = event.changes?.snapshot as
        { readonly name?: unknown; readonly code?: unknown } | undefined;
      const named = gone?.name || gone?.code;
      const raw =
        (event.objectTitle ? known(event.objectTitle, '') : '') ||
        event.objectLabel ||
        (typeof named === 'string' ? named : null);
      return raw
        ? readableObjectLabel(raw, (code) => {
            if (code.startsWith('channel:'))
              return (
                known(`notificationSettings.channel.${code.slice(8)}`, '') ||
                null
              );
            const name = objectType(code);
            return name === code ? null : name;
          })
        : null;
    },
    [known, objectType],
  );
  // An API key call reads as the key, with its owner under it (audit.md, "Ai làm, thuộc đơn vị nào").
  const actor = useCallback(
    (event: AuditEvent) =>
      event.actorType === 'system'
        ? t('audit.system')
        : (event.apiKeyName ??
          event.actorName ??
          event.actorAccount ??
          t('audit.unknownUser')),
    [t],
  );
  /**
   * The second line under the actor: the account, or the key's owner for an API key. The unit is not repeated here; it
   * has its own column as a chip (visual redo A2).
   */
  const actorDetail = useCallback((event: AuditEvent): string | undefined => {
    if (event.actorType === 'system') return undefined;
    return (
      (event.apiKeyName
        ? (event.actorName ?? event.actorAccount)
        : event.actorAccount) ?? undefined
    );
  }, []);
  const subsystem = useCallback(
    (key: string) =>
      key === SETTINGS_SUBSYSTEM
        ? t('audit.subsystems.settings')
        : known(`docs.subsystems.${key}`, key),
    [known, t],
  );
  /** "Subsystem › Module" of a row, with the module's title from `GET /api/audit/modules` when it is there. */
  const place = useCallback(
    (
      event: Pick<AuditEvent, 'subsystem' | 'module'>,
      modules: readonly AuditModule[],
    ): { subsystem?: string; module?: string } => {
      const found = modules.find((entry) => entry.module === event.module);
      const subsystemKey =
        (booksOff ? PLACE_WITHOUT_BOOKS[event.module ?? ''] : undefined) ??
        event.subsystem ??
        found?.subsystem;
      // A module nothing lists is a document type's own (`doc.jobCard`): named as the type is.
      const typed = event.module?.startsWith('doc.')
        ? objectType(event.module.slice(4))
        : undefined;
      const moduleTitle = found
        ? known(found.title, event.module ?? '')
        : event.module
          ? known(`audit.modules.${event.module}`, typed ?? event.module)
          : undefined;
      return {
        subsystem: subsystemKey ? subsystem(subsystemKey) : undefined,
        module: moduleTitle,
      };
    },
    [booksOff, known, objectType, subsystem],
  );
  const device = useCallback(
    (event: AuditEvent) =>
      [
        event.deviceType && event.deviceType !== 'other'
          ? known(`audit.deviceTypes.${event.deviceType}`, event.deviceType)
          : undefined,
        event.os,
        event.browser,
      ].filter(Boolean),
    [known],
  );
  const time = useCallback(
    (value: string) => format.format(new Date(value)),
    [format],
  );
  /** The time of day and the date apart, for a cell that shows them on two lines. */
  const timeParts = useCallback(
    (value: string) => ({
      clock: format.clock(new Date(value)),
      date: format.date(new Date(value)),
    }),
    [format],
  );
  // One object per language and translation, so lists that depend on it are not rebuilt on every render.
  return useMemo(
    () => ({
      t,
      known,
      action,
      objectType,
      objectLabel,
      actor,
      actorDetail,
      subsystem,
      place,
      device,
      time,
      timeParts,
    }),
    [
      t,
      known,
      action,
      objectType,
      objectLabel,
      actor,
      actorDetail,
      subsystem,
      place,
      device,
      time,
      timeParts,
    ],
  );
}

/** Where the person page of an actor lives, when the viewer may open it (audit.md, "Ai làm, thuộc đơn vị nào"). */
export function useActorHref(): (event: AuditEvent) => string | undefined {
  const canReadUsers = useCan({
    resource: { type: 'user', id: '*' },
    action: 'read',
  }).can;
  const canOpenPermissions = useCan({
    resource: { type: 'settings', id: 'authorization.permission-sets' },
    action: 'read',
  }).can;
  return useCallback(
    (event: AuditEvent) =>
      canReadUsers &&
      canOpenPermissions &&
      event.actorType === 'user' &&
      event.actorId &&
      !event.apiKeyName
        ? `/settings/users/${encodeURIComponent(event.actorId)}?userTab=access`
        : undefined,
    [canReadUsers, canOpenPermissions],
  );
}

/**
 * The tone of a unit chip: the tone of the top-level unit above it, read from the organisation tree when the viewer may
 * read it (`settings:org.units`), otherwise hashed from the unit itself (`unitToneOf`).
 */
export function useUnitTone(): (unitId: string) => Tone {
  const canReadTree = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  const tree = useSettingsData<{
    data: readonly { id: string; parentId: string | null }[] | null;
  }>('org/units', { active: canReadTree });
  const parents = useMemo(() => {
    const units = canReadTree ? tree.data?.data : undefined;
    return new Map((units ?? []).map((unit) => [unit.id, unit.parentId]));
  }, [canReadTree, tree.data]);
  return useCallback(
    (unitId: string) =>
      unitToneOf(unitId, parents.size ? (id) => parents.get(id) : undefined),
    [parents],
  );
}

/**
 * The identity tone of each action type (docs/design/visual-language.md, "Bảng màu nhận diện"): data cyan, export
 * magenta, security violet, administration lime, the same hues the `--audit-*` aliases name. A type is an identity, not a
 * status: its tile is a square and its label a small-cornered chip, never a pill.
 */
export const CATEGORY_TONE: Record<AuditEvent['category'], Tone> = {
  data: 'cyan',
  export: 'magenta',
  security: 'violet',
  admin: 'lime',
};

export type AuditLabels = ReturnType<typeof useAuditLabels>;

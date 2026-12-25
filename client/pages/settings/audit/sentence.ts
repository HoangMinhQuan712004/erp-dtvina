import { labelOf } from './detail-keys.js';
import type { AuditLabels } from './labels.js';
import type { AuditEvent } from './model.js';

/**
 * What a row did, as a sentence that names the exact change (docs/design/soat-phien-truoc-lam.md, "Câu nói rõ").
 * "bật Hộp thư của “Có việc duyệt mới”", "đổi quyền của vai trò Thủ kho: Hoá đơn mua: thêm Xem" read from the
 * before/after the row already stores in `changes`, so no writer has to word its own row. A row this file has no case
 * for returns `null` and the list keeps the verb and the object it always had; a row with some changed fields and no
 * case gets "(đổi: A, B)" after its verb.
 */

/** A piece of the sentence: plain words, or the name of a thing (shown heavier). */
export type Piece = string | { readonly b: string };

export interface SentenceExtras {
  /** A notification type's name from its id; `null` when the viewer may not read them. */
  readonly scenarioName?: (id: string) => string | null;
}

const OPEN = '';
const CLOSE = '';

type Vars = Readonly<Record<string, string | { readonly b: string }>>;

/** One locale sentence with its variables, the names in `{ b }` marked heavier. */
function compose(labels: AuditLabels, key: string, vars: Vars): Piece[] {
  const plain: Record<string, string> = {};
  for (const [name, value] of Object.entries(vars))
    plain[name] =
      typeof value === 'string' ? value : `${OPEN}${value.b}${CLOSE}`;
  const text = labels.t(`soatLam.audit.s.${key}`, {
    ...plain,
    interpolation: { escapeValue: false },
  });
  return text
    .split(new RegExp(`${OPEN}(.*?)${CLOSE}`, 'u'))
    .map((part, index): Piece => (index % 2 === 1 ? { b: part } : part))
    .filter((part) => part !== '');
}

/** The sentence as one string: the key two rows are "the same line" by when grouped. */
export function pieceText(pieces: readonly Piece[]): string {
  return pieces
    .map((piece) => (typeof piece === 'string' ? piece : piece.b))
    .join('');
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const asArray = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? (value as readonly unknown[]) : [];

const MAX_VALUE = 36;

function shorten(text: string): string {
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE - 1)}…` : text;
}

/** A stored value in words; `undefined` for an object or a long list that a sentence cannot carry. */
function valueText(labels: AuditLabels, value: unknown): string | undefined {
  if (value === null || value === undefined || value === '')
    return labels.t('soatLam.audit.s.empty');
  if (typeof value === 'boolean')
    return labels.t(value ? 'soatLam.audit.s.yes' : 'soatLam.audit.s.no');
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return shorten(value);
  return undefined;
}

type Fields = Readonly<Record<string, { from?: unknown; to?: unknown }>>;

function fieldsOf(event: AuditEvent): Fields {
  const fields = event.changes?.fields;
  return isRecord(fields) ? fields : {};
}

function fieldName(
  labels: AuditLabels,
  event: AuditEvent,
  key: string,
): string {
  const title = event.fieldTitles?.[key];
  const plain = labelOf(labels.known, key);
  return title ? labels.known(title, plain) : plain;
}

/** "đổi Địa chỉ của Công ty …": one field says from and to, several say which. */
function fieldsSentence(
  labels: AuditLabels,
  event: AuditEvent,
  what: string,
  skip: readonly string[] = [],
): Piece[] | null {
  const entries = Object.entries(fieldsOf(event)).filter(
    ([key]) => !skip.includes(key),
  );
  if (entries.length === 0) return null;
  if (entries.length === 1) {
    const [key, change] = entries[0];
    const field = fieldName(labels, event, key);
    if (typeof change.to === 'boolean' && typeof change.from !== 'object')
      return compose(labels, change.to ? 'switchOn' : 'switchOff', {
        field,
        what: { b: what },
      });
    const from = valueText(labels, change.from);
    const to = valueText(labels, change.to);
    if (from !== undefined && to !== undefined) {
      const empty = labels.t('soatLam.audit.s.empty');
      if (
        change.from === null ||
        change.from === undefined ||
        change.from === ''
      )
        return compose(labels, 'fieldSet', { field, what: { b: what }, to });
      if (to === empty)
        return compose(labels, 'fieldClear', {
          field,
          what: { b: what },
          from,
        });
      return compose(labels, 'fieldChange', {
        field,
        what: { b: what },
        from,
        to,
      });
    }
  }
  return compose(labels, 'fieldsMany', {
    fields: entries.map(([key]) => fieldName(labels, event, key)).join(', '),
    what: { b: what },
  });
}

const actionWord = (labels: AuditLabels, action: string): string =>
  labels.known(`docs.actions.${action}`, labelOf(labels.known, action));

/** Actions of a role's document types, before and after: "Hoá đơn mua: thêm Xem, bỏ Sửa". */
function roleChanges(labels: AuditLabels, event: AuditEvent): string | null {
  const documents = asArray(event.changes?.details?.documents);
  const lines: string[] = [];
  for (const entry of documents) {
    if (!isRecord(entry) || typeof entry.type !== 'string') continue;
    const before = isRecord(entry.before) ? asArray(entry.before.actions) : [];
    const after = isRecord(entry.after) ? asArray(entry.after.actions) : [];
    const added = after.filter((a) => !before.includes(a)).map(String);
    const removed = before.filter((a) => !after.includes(a)).map(String);
    const parts = [
      added.length
        ? labels.t('soatLam.audit.s.add', {
            list: added.map((a) => actionWord(labels, a)).join(', '),
          })
        : '',
      removed.length
        ? labels.t('soatLam.audit.s.remove', {
            list: removed.map((a) => actionWord(labels, a)).join(', '),
          })
        : '',
    ].filter(Boolean);
    if (parts.length === 0) continue;
    lines.push(`${labels.objectType(entry.type)}: ${parts.join(', ')}`);
  }
  if (lines.length === 0) return null;
  const shown = lines.slice(0, 2).join('; ');
  return lines.length > 2
    ? `${shown} ${labels.t('soatLam.audit.s.more', { count: lines.length - 2 })}`
    : shown;
}

function detailsOf(event: AuditEvent): Record<string, unknown> {
  const details = event.changes?.details;
  return isRecord(details) ? details : {};
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/**
 * The words after the person for one row, or `null` to keep the generic verb and object. Pure: the same row gives the
 * same pieces, so identical rows can be told by their text.
 */
export function describeEvent(
  labels: AuditLabels,
  event: AuditEvent,
  extras: SentenceExtras = {},
): Piece[] | null {
  if (event.result !== 'success') return null;
  const object = labels.objectLabel(event) ?? '';
  const details = detailsOf(event);
  const fields = fieldsOf(event);
  switch (event.action) {
    case 'notification.scenarioSwitch': {
      const [id, channel] = (event.objectLabel ?? '').split(' › ');
      const enabled = fields.enabled?.to;
      if (!id || !channel || typeof enabled !== 'boolean') return null;
      return compose(labels, enabled ? 'channelOn' : 'channelOff', {
        channel: {
          b: labels.known(`notificationSettings.channel.${channel}`, channel),
        },
        what: { b: extras.scenarioName?.(id) ?? id },
      });
    }
    case 'notification.channelSwitch': {
      const enabled = fields.enabled?.to;
      if (!event.objectLabel || typeof enabled !== 'boolean') return null;
      return compose(labels, enabled ? 'wholeChannelOn' : 'wholeChannelOff', {
        channel: {
          b: labels.known(
            `notificationSettings.channel.${event.objectLabel}`,
            event.objectLabel,
          ),
        },
      });
    }
    case 'numbering.settingsUpdate': {
      const manual = fields.manualNumber?.to;
      if (typeof manual === 'boolean' && Object.keys(fields).length === 1)
        return compose(labels, manual ? 'manualOn' : 'manualOff', {
          what: { b: object },
        });
      return fieldsSentence(labels, event, object);
    }
    case 'numbering.counterSet': {
      const change = fields.next;
      if (!change) return null;
      return compose(labels, 'counter', {
        what: { b: object },
        from: valueText(labels, change.from) ?? '',
        to: valueText(labels, change.to) ?? '',
      });
    }
    case 'numbering.seriesCreate':
      return compose(labels, 'seriesCreate', { what: { b: object } });
    case 'numbering.seriesDelete':
      return compose(labels, 'seriesDelete', { what: { b: object } });
    case 'numbering.seriesUpdate': {
      const changed = Object.keys(fields).map((key) =>
        fieldName(labels, event, key),
      );
      if (changed.length === 0) return null;
      return compose(labels, 'seriesUpdate', {
        what: { b: object },
        fields: changed.join(', '),
      });
    }
    case 'print.templateDefault': {
      const on = fields.isDefault?.to;
      if (typeof on !== 'boolean') return null;
      return compose(labels, on ? 'printDefaultOn' : 'printDefaultOff', {
        what: { b: object },
      });
    }
    case 'print.templateUpload': {
      const target = text(details.target)?.replace(/^document:/u, '');
      if (!target) return null;
      return compose(labels, 'printUpload', {
        what: { b: object },
        type: { b: labels.objectType(target) },
      });
    }
    case 'permission.roleCreate':
      return compose(labels, 'roleCreate', { what: { b: object } });
    case 'permission.roleDelete':
      return compose(labels, 'roleDelete', { what: { b: object } });
    case 'permission.roleUpdate': {
      const changes = roleChanges(labels, event);
      return changes
        ? compose(labels, 'roleUpdate', { what: { b: object }, changes })
        : null;
    }
    case 'permission.assign':
    case 'permission.unassign': {
      const role = text(details.roleTitle) ?? text(details.role);
      if (!role || !object) return null;
      return compose(
        labels,
        event.action === 'permission.assign' ? 'roleGive' : 'roleTake',
        { role: { b: role }, who: { b: object } },
      );
    }
    case 'permission.userRoles': {
      const added = asArray(details.added).map(String);
      const removed = asArray(details.removed).map(String);
      const parts = [
        added.length
          ? labels.t('soatLam.audit.s.add', { list: added.join(', ') })
          : '',
        removed.length
          ? labels.t('soatLam.audit.s.remove', { list: removed.join(', ') })
          : '',
      ].filter(Boolean);
      if (parts.length === 0 || !object) return null;
      return compose(labels, 'userRoles', {
        who: { b: object },
        changes: parts.join('; '),
      });
    }
    case 'approval.flowUpdate': {
      const levels = isRecord(details.levels) ? details.levels : undefined;
      if (!levels || levels.from === levels.to) return null;
      return compose(labels, 'flowLevels', {
        what: { b: object },
        from: String(levels.from),
        to: String(levels.to),
      });
    }
    case 'features.update':
      return compose(labels, 'featuresUpdate', {});
    case 'accounting.settingsUpdate':
    case 'accounting.companyUpdate':
      return object ? fieldsSentence(labels, event, object) : null;
    default:
      return null;
  }
}

/** "(đổi: A, B)" for an update row no case words: the fields at least are named. */
export function changedFields(
  labels: AuditLabels,
  event: AuditEvent,
): string | null {
  if (event.result !== 'success' || !/update$/iu.test(event.action))
    return null;
  const keys = Object.keys(fieldsOf(event));
  if (keys.length === 0 || keys.length > 4) return null;
  return keys.map((key) => fieldName(labels, event, key)).join(', ');
}

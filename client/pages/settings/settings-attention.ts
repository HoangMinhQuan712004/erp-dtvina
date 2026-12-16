/**
 * What System settings tells the person at a glance: the things that are stuck or missing, one sentence and one button
 * each (storage/ui-workflow/vong-3/cai-dat-5-man-v2, "Trang Cài đặt (00)"). The server counts them (M1, M2, the Users
 * summary, the invitations, the company record); this file only decides which to show and in what order. It is pure, so
 * a test can feed it numbers.
 *
 * Only real things are listed: a row appears when its own count is above zero, and a module the viewer may not open
 * is never asked (`useSettingsAttention`).
 */

/** What `GET /api/erp/settingsFigures/stuck` answers. */
export interface StuckAnswer {
  readonly documents: number;
  readonly units: number;
  readonly items: readonly {
    readonly unitId: string | null;
    readonly title: string | null;
    readonly documents: number;
    readonly reasons: readonly ('noReceiver' | 'approverDisabled' | 'noHead')[];
  }[];
}

export interface AttentionInput {
  readonly stuck?: StuckAnswer;
  readonly push?: {
    readonly withoutDevice: number;
    readonly configured: boolean;
  };
  readonly users?: { readonly total: number; readonly withoutUnit: number };
  readonly expiredInvitations?: number;
  /** How many units exist and how many roles a person made (not the built-in ones); `undefined` while unknown. */
  readonly units?: number;
  readonly roles?: number;
  /** The company record; `undefined` while unknown or not readable. */
  readonly company?: {
    readonly companyName?: unknown;
    readonly taxId?: unknown;
    readonly address?: unknown;
  };
  /** Kế toán off: the sentences name no invoice and no tax return. */
  readonly noBooks?: boolean;
  /** Where each button leads, from the registered routes. */
  readonly to: {
    readonly organization?: string;
    readonly users?: string;
    readonly permissions?: string;
    readonly channels?: string;
    readonly company?: string;
  };
}

export interface Sentence {
  readonly key: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export interface AttentionItem {
  /** The key of the settings row it belongs to (`SettingsEntry.key`). */
  readonly row: string;
  /** `warn`: something is stuck or wrong. `todo`: a first step of a new installation. */
  readonly kind: 'warn' | 'todo';
  readonly say: Sentence;
  /** Translation key of the button and where it goes. */
  readonly button: string;
  readonly to: string;
  /**
   * A button that does the thing on the spot instead of going to `to` (`pushReminder`: the reminder to turn on push,
   * the same action as on Thông báo › Kênh gửi). A viewer who may not do it gets the link.
   */
  readonly action?: 'pushReminder';
  /** What the block at the top says when this is the most urgent item. */
  readonly lead?: {
    readonly label: string;
    readonly title: Sentence;
    readonly effect: Sentence;
    /** A second short sentence under the effect, when more than one unit is stuck. */
    readonly extra?: Sentence;
  };
}

const filled = (value: unknown): boolean =>
  typeof value === 'string' ? value.trim().length > 0 : value != null;

/** The company fields that print on every document and are still empty, in the order of the form. */
export function missingCompanyFields(
  company: AttentionInput['company'],
): readonly ('taxId' | 'address')[] {
  if (!company) return [];
  return (['taxId', 'address'] as const).filter(
    (field) => !filled(company[field]),
  );
}

/** A new installation: nobody but the first administrator yet, and the company is not filled in. */
export function isFreshInstall(input: AttentionInput): boolean {
  return (
    input.company !== undefined &&
    missingCompanyFields(input.company).length > 0 &&
    (input.users?.total ?? 2) <= 1
  );
}

/** The items to show, most urgent first. */
export function attentionItems(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  const org = input.to.organization;
  const stuck = input.stuck;
  if (stuck && stuck.documents > 0 && org) {
    const top = [...stuck.items].sort((a, b) => b.documents - a.documents)[0];
    const reason = top?.reasons.includes('noHead')
      ? 'noHead'
      : (top?.reasons[0] ?? 'noReceiver');
    const named = top?.title ? 'unit' : 'generic';
    const count = top?.documents ?? stuck.documents;
    const params = { count, unit: top?.title ?? '' };
    items.push({
      row: 'settingsOrganization',
      kind: 'warn',
      say: { key: `settingsAttention.stuck.${named}.${reason}`, params },
      button: `settingsAttention.stuck.button.${reason === 'noHead' ? 'setHead' : 'open'}`,
      to: top?.unitId ? `${org}?u=${encodeURIComponent(top.unitId)}` : org,
      lead: {
        label: 'settingsAttention.stuck.label',
        title: { key: `settingsAttention.stuck.${named}.${reason}`, params },
        effect: { key: `settingsAttention.stuck.effect.${reason}` },
        extra:
          stuck.units > 1
            ? {
                key: 'settingsAttention.stuck.others',
                params: { count: stuck.units - 1 },
              }
            : undefined,
      },
    });
  }
  const missing = missingCompanyFields(input.company);
  if (missing.length > 0 && input.to.company) {
    const fresh = isFreshInstall(input);
    items.push({
      row: 'accountingCompany',
      kind: fresh ? 'todo' : 'warn',
      say: {
        key:
          missing.length === 2
            ? 'settingsAttention.company.missingBoth'
            : `settingsAttention.company.missing.${missing[0]}`,
      },
      button: 'settingsAttention.company.button',
      to: input.to.company,
      lead: fresh
        ? {
            label: 'settingsAttention.fresh.label',
            title: { key: 'settingsAttention.fresh.title' },
            effect: {
              key: input.noBooks
                ? 'settingsAttention.fresh.effectPlain'
                : 'settingsAttention.fresh.effect',
            },
          }
        : {
            label: 'settingsAttention.company.label',
            title: {
              key:
                missing.length === 2
                  ? 'settingsAttention.company.titleBoth'
                  : `settingsAttention.company.title.${missing[0]}`,
            },
            effect: {
              key: input.noBooks
                ? 'settingsAttention.company.effectPlain'
                : 'settingsAttention.company.effect',
            },
          },
    });
  }
  // A new installation: nothing to arrange yet. The row says so and its one button makes the first one.
  if (input.units === 0 && org)
    items.push({
      row: 'settingsOrganization',
      kind: 'todo',
      say: { key: 'settingsAttention.noUnits.say' },
      button: 'settingsAttention.noUnits.button',
      to: `${org}/units/new`,
    });
  const roleList = input.to.permissions;
  if (input.roles === 0 && roleList)
    items.push({
      row: 'settingsPermissions',
      kind: 'todo',
      say: { key: 'settingsAttention.noRoles.say' },
      button: 'settingsAttention.noRoles.button',
      to: `${roleList}/roles/new`,
    });
  const people = input.users;
  if (people && people.withoutUnit > 0 && people.total > 1 && org)
    items.push({
      row: 'settingsOrganization',
      kind: 'warn',
      say: {
        key: 'settingsAttention.noUnit.say',
        params: { count: people.withoutUnit },
      },
      button: 'settingsAttention.noUnit.button',
      to: `${org}?v=nounit`,
    });
  const users = input.to.users;
  if (input.expiredInvitations && input.expiredInvitations > 0 && users)
    items.push({
      row: 'settingsUsers',
      kind: 'warn',
      say: {
        key: 'settingsAttention.invitations.say',
        params: { count: input.expiredInvitations },
      },
      button: 'settingsAttention.invitations.button',
      to: `${users}/invitations`,
    });
  const push = input.push;
  if (push?.configured && push.withoutDevice > 0 && input.to.channels)
    items.push({
      row: 'notificationManagement',
      kind: 'warn',
      say: {
        key: 'settingsAttention.push.say',
        params: { count: push.withoutDevice },
      },
      button: 'settingsAttention.push.button',
      to: input.to.channels,
      action: 'pushReminder',
    });
  if (people && people.total <= 1 && users)
    items.push({
      row: 'settingsUsers',
      kind: 'todo',
      say: { key: 'settingsAttention.onlyYou.say' },
      button: 'settingsAttention.onlyYou.button',
      to: `${users}/create`,
    });
  return items;
}

/** The block at the top: the first item that has something to say there, and the others for the rows. */
export function splitLead(items: readonly AttentionItem[]): {
  readonly lead?: AttentionItem;
  readonly rows: readonly AttentionItem[];
  readonly more: number;
} {
  const lead = items.find((item) => item.lead);
  // A row shows one item; its other items are counted, not drawn.
  const seen = new Set<string>();
  const rows: AttentionItem[] = [];
  let more = 0;
  for (const item of items) {
    if (item === lead) continue;
    if (seen.has(item.row)) {
      more += 1;
      continue;
    }
    seen.add(item.row);
    rows.push(item);
  }
  return { lead, rows, more };
}

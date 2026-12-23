/**
 * The jobs the front page of System settings lists (storage/ui-workflow/qt-bo-o/de-bai-trang-dau-cai-dat.md). The server
 * counts (`/erp/settingsFront`, `/systemStatus`); this file only decides which jobs there are and in what order. It is
 * pure, so a test can feed it numbers. A job appears when its own number says so, and only when the viewer can open the
 * page it is dealt with on.
 */
import type { SystemStatus } from '#hooks/use-system-status';

/** A part of the server's answer: absent without the permission, marked when it could not be read. */
export type Part<T> = T | { readonly failed: true };

export const read = <T extends object>(
  part: Part<T> | undefined,
): T | undefined => (part && !('failed' in part) ? part : undefined);

export const broken = (part: object | undefined): boolean =>
  part !== undefined && 'failed' in part;

export interface FrontData {
  readonly modules: readonly { key: string; enabled: boolean }[];
  readonly features?: Part<{ on: number; total: number }>;
  readonly company?: Part<{
    name: string;
    taxId: string;
    address: string;
    phone: string;
    hasLogo: boolean;
    mayEdit: boolean;
  }>;
  readonly people?: Part<{
    total: number;
    withoutUnit: number;
    expiredInvitations: number;
  }>;
  readonly organization?: Part<{
    units: number;
    withoutHead: number;
    withPeople: number;
    stuckDocuments: number;
    stuckUnitId: string | null;
  }>;
  readonly roles?: Part<{ custom: number }>;
  readonly push?: Part<{ withoutDevice: number; configured: boolean }>;
  readonly approvals?: Part<{ types: number }>;
  readonly numbering?: Part<{ type: string; next: string | null }>;
  readonly postponed: readonly string[];
}

export type JobKey =
  | 'backup'
  | 'disk'
  | 'stuck'
  | 'server'
  | 'addPeople'
  | 'noUnits'
  | 'heads'
  | 'noUnit'
  | 'noRoles'
  | 'letterHead'
  | 'invitations'
  | 'push';

export type LetterField = 'logo' | 'phone' | 'taxId' | 'address';

export interface Job {
  readonly key: JobKey;
  readonly urgent: boolean;
  /** Translation key under `settingsFront.jobs.` for the name, the line under it and the button. */
  readonly heading: string;
  readonly note: string;
  readonly button: string;
  readonly params?: Readonly<Record<string, string | number>>;
  readonly to: string;
  /** `letterHead` only: what is empty, and what may be filled in on the row itself. */
  readonly missing?: readonly LetterField[];
  readonly inline?: { readonly logo: boolean; readonly phone: boolean };
}

/** Where each job is dealt with: a path is there only for a viewer who may do the job. */
export interface JobLinks {
  /** The organisation page, for who may change it. */
  readonly organization?: string;
  readonly users?: string;
  readonly newUser?: string;
  readonly newRole?: string;
  readonly company?: string;
  readonly channels?: string;
  readonly systemStatus?: string;
}

const filled = (value: unknown): boolean =>
  typeof value === 'string' ? value.trim().length > 0 : value != null;

/** The company fields that print on every document and are still empty, in the order of the form. */
export function missingCompanyFields(
  company: { readonly taxId?: unknown; readonly address?: unknown } | undefined,
): readonly ('taxId' | 'address')[] {
  if (!company) return [];
  return (['taxId', 'address'] as const).filter(
    (field) => !filled(company[field]),
  );
}

export function buildJobs(input: {
  readonly front?: FrontData;
  readonly status?: SystemStatus;
  readonly links: JobLinks;
}): Job[] {
  const { front, status, links } = input;
  const jobs: Job[] = [];
  const add = (job: Omit<Job, 'urgent'> & { urgent?: boolean }): void => {
    jobs.push({ urgent: false, ...job });
  };
  const checks = links.systemStatus ? (status?.checks ?? []) : [];

  const backup = checks.find((check) => check.key === 'backup');
  if (backup && backup.level !== 'ok') {
    const code = ['untracked', 'failed', 'stale', 'noOffsite'].includes(
      backup.code,
    )
      ? backup.code
      : 'unknown';
    add({
      key: 'backup',
      urgent: ['untracked', 'failed', 'stale'].includes(code),
      heading: 'backup.title',
      note: `backup.${code}`,
      button: code === 'untracked' ? 'backup.how' : 'openServer',
      to: links.systemStatus!,
    });
  }
  const disk = checks.find((check) => check.key === 'disk');
  if (disk && disk.level !== 'ok') {
    const params = disk.params;
    add({
      key: 'disk',
      urgent: disk.level === 'down',
      heading: disk.level === 'down' ? 'disk.full' : 'disk.title',
      note: params ? 'disk.note' : 'disk.unknown',
      params: params
        ? { size: Number(params.gigabytes), percent: Number(params.percent) }
        : undefined,
      button: 'openServer',
      to: links.systemStatus!,
    });
  }
  const org = links.organization;
  const organization = read(front?.organization);
  if (organization && organization.stuckDocuments > 0 && org)
    add({
      key: 'stuck',
      urgent: true,
      heading: 'stuck.title',
      note: 'stuck.note',
      params: { count: organization.stuckDocuments },
      button: 'stuck.button',
      to: organization.stuckUnitId
        ? `${org}?u=${encodeURIComponent(organization.stuckUnitId)}`
        : org,
    });
  // Every other check that is not good; an assistant nobody ever connected is not a fault.
  const others = checks.filter(
    (check) =>
      check.level !== 'ok' &&
      check.key !== 'backup' &&
      check.key !== 'disk' &&
      !(check.key === 'ai' && check.code === 'none'),
  );
  if (others.length)
    add({
      key: 'server',
      urgent: others.some((check) => check.level === 'down'),
      heading: 'server.title',
      note: 'server.note',
      params: { count: others.length },
      button: 'openServer',
      to: links.systemStatus!,
    });

  const people = read(front?.people);
  const users = links.users;
  if (people && people.total <= 1 && links.newUser)
    add({
      key: 'addPeople',
      heading: 'addPeople.title',
      note:
        organization && organization.units > 0 && organization.withPeople === 0
          ? 'addPeople.noUnitHasPeople'
          : 'addPeople.onlyYou',
      button: 'addPeople.button',
      to: links.newUser,
    });
  if (organization?.units === 0 && org)
    add({
      key: 'noUnits',
      heading: 'noUnits.title',
      note: 'noUnits.note',
      button: 'noUnits.button',
      to: `${org}/units/new`,
    });
  if (organization && organization.withoutHead > 0 && org)
    add({
      key: 'heads',
      heading: 'heads.title',
      note: 'heads.note',
      params: { count: organization.withoutHead },
      button: 'heads.button',
      to: `${org}?f=nohead`,
    });
  if (people && people.withoutUnit > 0 && people.total > 1 && org)
    add({
      key: 'noUnit',
      heading: 'noUnit.title',
      note: 'noUnit.note',
      params: { count: people.withoutUnit },
      button: 'noUnit.button',
      to: `${org}?v=nounit`,
    });
  if (read(front?.roles)?.custom === 0 && links.newRole)
    add({
      key: 'noRoles',
      heading: 'noRoles.title',
      note: 'noRoles.note',
      button: 'noRoles.button',
      to: links.newRole,
    });
  const company = read(front?.company);
  if (company?.mayEdit && links.company) {
    const missing: LetterField[] = [];
    if (!company.hasLogo) missing.push('logo');
    if (!filled(company.phone)) missing.push('phone');
    missing.push(...missingCompanyFields(company));
    if (missing.length) {
      const inline = {
        logo: missing.includes('logo'),
        phone: missing.includes('phone'),
      };
      const here = inline.logo || inline.phone;
      add({
        key: 'letterHead',
        heading: 'letterHead.title',
        note: 'letterHead.note',
        button: here ? 'letterHead.save' : 'letterHead.open',
        to: links.company,
        missing,
        inline: here ? inline : undefined,
      });
    }
  }
  if (people && people.expiredInvitations > 0 && users)
    add({
      key: 'invitations',
      heading: 'invitations.title',
      note: 'invitations.note',
      params: { count: people.expiredInvitations },
      button: 'invitations.button',
      to: `${users}/invitations`,
    });
  const push = read(front?.push);
  if (push?.configured && push.withoutDevice > 0 && links.channels)
    add({
      key: 'push',
      heading: 'push.title',
      note: 'push.note',
      params: { count: push.withoutDevice },
      button: 'push.button',
      to: links.channels,
    });
  return jobs;
}

/** The jobs shown, urgent ones first, and those this person put off. An urgent job is never put off. */
export function splitJobs(
  jobs: readonly Job[],
  postponed: readonly string[],
): { readonly open: readonly Job[]; readonly later: readonly Job[] } {
  const off = new Set(postponed);
  const later = jobs.filter((job) => !job.urgent && off.has(job.key));
  const open = jobs.filter((job) => job.urgent || !off.has(job.key));
  return {
    open: [
      ...open.filter((job) => job.urgent),
      ...open.filter((job) => !job.urgent),
    ],
    later,
  };
}

/** How many jobs show before "Xem N việc nữa". */
export const SHOWN_JOBS = 4;

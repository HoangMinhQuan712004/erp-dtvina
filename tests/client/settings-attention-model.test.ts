import { describe, expect, it } from 'vitest';

import {
  buildJobs,
  missingCompanyFields,
  splitJobs,
  type FrontData,
  type JobLinks,
} from '../../client/pages/settings/settings-attention.js';
import type {
  SystemCheck,
  SystemStatus,
} from '../../client/hooks/use-system-status.js';

const LINKS: JobLinks = {
  organization: '/settings/organization',
  users: '/settings/users',
  newUser: '/settings/users/create',
  newRole: '/settings/permissions/roles/new',
  company: '/settings/accounting/company',
  channels: '/settings/notifications/channels',
  systemStatus: '/settings/system-status',
};

const COMPANY = {
  name: 'Minh An',
  taxId: '0109876543',
  address: 'Hà Nội',
  phone: '028 1',
  hasLogo: true,
  mayEdit: true,
};
const ORG = {
  units: 3,
  withoutHead: 0,
  withPeople: 3,
  stuckDocuments: 0,
  stuckUnitId: null,
};
const PEOPLE = { total: 12, withoutUnit: 0, expiredInvitations: 0 };

const front = (more: Partial<FrontData> = {}): FrontData => ({
  modules: [],
  company: COMPANY,
  people: PEOPLE,
  organization: ORG,
  roles: { custom: 2 },
  push: { withoutDevice: 0, configured: true },
  postponed: [],
  ...more,
});

const status = (...checks: SystemCheck[]): SystemStatus => ({
  level: 'ok',
  problems: 0,
  checkedAt: '2026-12-23T00:00:00Z',
  checks,
});
const check = (
  key: SystemCheck['key'],
  level: SystemCheck['level'],
  code: string,
  params?: SystemCheck['params'],
): SystemCheck => ({ key, level, code, params });

const keys = (jobs: readonly { key: string }[]) => jobs.map((job) => job.key);

describe('the jobs of the front page of System settings', () => {
  it('has none when every number is in order', () => {
    expect(
      buildJobs({
        front: front(),
        status: status(check('backup', 'ok', 'ok')),
        links: LINKS,
      }),
    ).toEqual([]);
  });

  it('lists only real jobs, the urgent ones first', () => {
    const jobs = buildJobs({
      front: front({
        company: { ...COMPANY, hasLogo: false, phone: '' },
        people: { total: 1, withoutUnit: 0, expiredInvitations: 2 },
        organization: { ...ORG, withoutHead: 3, withPeople: 0 },
        push: { withoutDevice: 4, configured: true },
      }),
      status: status(
        check('backup', 'warn', 'untracked'),
        check('disk', 'warn', 'low', { gigabytes: 9.8, percent: 12 }),
        // An assistant nobody connected is not a fault.
        check('ai', 'warn', 'none'),
      ),
      links: LINKS,
    });
    expect(keys(splitJobs(jobs, []).open)).toEqual([
      'backup',
      'disk',
      'addPeople',
      'heads',
      'letterHead',
      'invitations',
      'push',
    ]);
    expect(jobs.find((job) => job.key === 'backup')!.urgent).toBe(true);
    expect(jobs.find((job) => job.key === 'addPeople')!.note).toBe(
      'addPeople.noUnitHasPeople',
    );
    expect(jobs.find((job) => job.key === 'heads')!.to).toBe(
      '/settings/organization?f=nohead',
    );
    expect(jobs.find((job) => job.key === 'letterHead')).toMatchObject({
      missing: ['logo', 'phone'],
      inline: { logo: true, phone: true },
    });
  });

  it('puts an urgent job above the others and never lets it be put off', () => {
    const jobs = buildJobs({
      front: front({
        organization: {
          ...ORG,
          withoutHead: 1,
          stuckDocuments: 2,
          stuckUnitId: 'u 1',
        },
      }),
      status: status(
        check('disk', 'down', 'full', { gigabytes: 1, percent: 2 }),
      ),
      links: LINKS,
    });
    const { open, later } = splitJobs(jobs, ['disk', 'stuck', 'heads']);
    expect(keys(open)).toEqual(['disk', 'stuck']);
    expect(keys(later)).toEqual(['heads']);
    expect(open[1]!.to).toBe('/settings/organization?u=u%201');
    // Brought back, it stands after the urgent ones again.
    expect(keys(splitJobs(jobs, []).open)).toEqual(['disk', 'stuck', 'heads']);
  });

  it('gives no job to who cannot do it', () => {
    const jobs = buildJobs({
      front: front({
        company: { ...COMPANY, phone: '', mayEdit: false },
        people: { total: 1, withoutUnit: 0, expiredInvitations: 0 },
        organization: { ...ORG, units: 0, withoutHead: 0 },
        roles: { custom: 0 },
      }),
      status: status(check('backup', 'down', 'stale')),
      links: { users: '/settings/users', company: '/c' },
    });
    expect(jobs).toEqual([]);
  });

  it('keeps a part that could not be read out of the jobs', () => {
    expect(
      buildJobs({
        front: front({
          company: { failed: true },
          organization: { failed: true },
        }),
        links: LINKS,
      }),
    ).toEqual([]);
  });

  it('sends a letterhead missing only the address to the company page', () => {
    const [job] = buildJobs({
      front: front({ company: { ...COMPANY, address: ' ' } }),
      links: LINKS,
    });
    expect(job).toMatchObject({
      key: 'letterHead',
      missing: ['address'],
      button: 'letterHead.open',
    });
    expect(job!.inline).toBeUndefined();
  });

  it('names the company fields still empty', () => {
    expect(missingCompanyFields({ taxId: '', address: 'x' })).toEqual([
      'taxId',
    ]);
    expect(missingCompanyFields(undefined)).toEqual([]);
  });
});

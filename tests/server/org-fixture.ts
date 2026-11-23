/**
 * Shared helpers of the Tổ chức page tests (organization-ui.md, "Phiên T-S"): a request body, people created through
 * the Users API, a person holding exactly one role made of given grants, and units built through the API.
 */
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

export type Session = Awaited<ReturnType<typeof signIn>>;
export const PASSWORD = 'Member-test-123!';

export const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export const tag = () => randomUUID().replaceAll('-', '').slice(0, 8);

export interface Person {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly name: string;
}

/** A person made through the Users API; the username and address are unique. */
export async function person(admin: Session, name: string): Promise<Person> {
  const username = `u${tag()}`;
  const email = `${username}@example.test`;
  const response = await admin.fetch(
    '/users',
    send({ name, username, email, password: PASSWORD }),
  );
  expect(response.status).toBe(201);
  return {
    id: (await json<{ data: { id: string } }>(response)).data.id,
    username,
    email,
    name,
  };
}

export const ORG_READ = {
  resource: { type: 'settings', id: 'org.units' },
  actions: ['read'],
};
export const ORG_UPDATE = {
  resource: { type: 'settings', id: 'org.units' },
  actions: ['read', 'update'],
};

interface AppLike {
  readonly container: {
    resolve<T>(token: { readonly id?: unknown } | unknown): T;
  };
}

/** A person holding exactly one role made of `grants`, signed in. */
export async function holder(
  app: unknown,
  testApp: Parameters<typeof signIn>[0],
  admin: Session,
  name: string,
  grants: readonly {
    resource: { type: string; id: string };
    actions: string[];
  }[],
): Promise<Session & { readonly person: Person }> {
  const authz = (app as AppLike).container.resolve(authorizationToken) as {
    permissionSets: {
      create(input: unknown): Promise<unknown>;
      assign(input: unknown): Promise<unknown>;
    };
  };
  const who = await person(admin, name);
  const key = `t${tag()}`;
  await authz.permissionSets.create({
    key,
    grants: grants.map((grant) => ({
      resource: grant.resource,
      actions: grant.actions.map((action) => ({ action })),
    })),
  });
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.id },
  });
  const session = await signIn(testApp, {
    username: who.username,
    password: PASSWORD,
  });
  return Object.assign(session, { person: who });
}

/** Creates units through the API, in order. */
export async function units(
  admin: Session,
  list: readonly {
    id: string;
    title: string;
    parentId?: string;
    headId?: string;
    deputyIds?: string[];
  }[],
): Promise<void> {
  for (const unit of list)
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
}

export async function addMembers(
  admin: Session,
  unitId: string,
  userIds: readonly string[],
  extra: { primary?: boolean; title?: string } = {},
): Promise<void> {
  expect(
    (
      await admin.fetch(
        `/org/units/${unitId}/members`,
        send({ userIds, ...extra }),
      )
    ).status,
  ).toBe(200);
}

export async function reasonOf(response: Response): Promise<string> {
  return (await json<{ error: { reason: string } }>(response)).error.reason;
}

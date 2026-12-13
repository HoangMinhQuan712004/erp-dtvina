// Read-only API client for the audit (plus the one write it may do: the draft records of `--make-drafts`).
// Credentials come from the environment (E2E_EMAIL, E2E_PASSWORD, set from /root/.config/erp2-e2e.env) and are never printed.
export const DEFAULT_BASE = 'https://erpc.superbai.io/main';

export function createApi(base = DEFAULT_BASE) {
  const root = base.replace(/\/$/u, '');
  const origin = new URL(root).origin;
  let cookie = '';
  async function http(url, init = {}, attempt = 0) {
    const response = await fetch(`${root}/api${url}`, {
      ...init,
      headers: { origin, ...(cookie ? { cookie } : {}), ...init.headers },
    });
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const name = pair.split('=')[0];
      cookie = cookie
        .split('; ')
        .filter((item) => item && !item.startsWith(`${name}=`))
        .concat(pair)
        .join('; ');
    }
    if (response.status === 429 && attempt < 6) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      return http(url, init, attempt + 1);
    }
    return response;
  }
  async function json(url, { method = 'GET', body } = {}) {
    const response = await http(url, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(method === 'GET'
          ? {}
          : { 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text.slice(0, 200) };
    }
    return { status: response.status, data: parsed.data, error: parsed.error };
  }
  return {
    root,
    origin,
    json,
    get cookie() {
      return cookie;
    },
    async signIn() {
      const username = process.env.E2E_EMAIL;
      const password = process.env.E2E_PASSWORD;
      if (!username || !password)
        throw new Error(
          'Đặt E2E_EMAIL và E2E_PASSWORD (từ /root/.config/erp2-e2e.env).',
        );
      // Staging answers 502/503 while it restarts: wait and try again (up to 3 minutes) before giving up.
      let reply;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        reply = await json('/auth/sign-in/username', {
          method: 'POST',
          body: { username, password },
        }).catch(() => ({ status: 0 }));
        if (![0, 502, 503].includes(reply.status)) break;
        await new Promise((r) => setTimeout(r, 15_000));
      }
      if (reply.status !== 200)
        throw new Error(`Đăng nhập lỗi: HTTP ${reply.status}`);
      return cookie;
    },
    /** Cookies as Playwright wants them, for `context.addCookies`. */
    cookies() {
      return cookie
        .split('; ')
        .filter(Boolean)
        .map((pair) => {
          const [name, ...rest] = pair.split('=');
          // A `__Secure-` cookie must be set `secure`; Chrome sends it to http://127.0.0.1 (a trustworthy origin), so the
          // audit also runs against the dev server.
          if (name.startsWith('__Secure-') && root.startsWith('http://'))
            return {
              name,
              value: rest.join('='),
              domain: new URL(root).hostname,
              path: '/',
              secure: true,
            };
          return { name, value: rest.join('='), url: root };
        });
    },
  };
}

/** The whole text of a record's fields, to pick the one with the longest name (`[e2e]`, `[smoke]` names show the cut text). */
export function nameLength(record) {
  let longest = 0;
  for (const [key, value] of Object.entries(record)) {
    if (
      typeof value === 'string' &&
      /name|title|number|description|remark/i.test(key)
    )
      longest = Math.max(longest, value.length);
  }
  return longest;
}

/** A draft and an approved record of one type: the newest of each, preferring a test record with a long name. */
export async function pickRecords(api, type) {
  const reply = await api.json(`/documents/${type}/records?limit=60&offset=0`);
  const items = reply.data?.items ?? [];
  const rank = (r) =>
    (/\[(e2e|smoke)\]/i.test(JSON.stringify(r).slice(0, 4000)) ? 1000 : 0) +
    nameLength(r);
  const best = (list) =>
    [...list].sort(
      (a, b) =>
        rank(b) - rank(a) ||
        String(b.updatedAt).localeCompare(String(a.updatedAt)),
    )[0];
  const draft = best(
    items.filter((r) => ['draft', 'returned'].includes(r.status)),
  );
  const approved = best(
    items.filter((r) =>
      ['approved', 'active', 'completed', 'closed', 'paused'].includes(
        r.status,
      ),
    ),
  );
  const any = items[0];
  return {
    total: reply.data?.total ?? items.length,
    draft,
    approved,
    any,
    status: reply.status,
  };
}

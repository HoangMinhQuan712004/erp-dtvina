-- Phase 3 benchmark (docs/design/build-plan.md): one million audit rows on Postgres, then the queries the audit service
-- runs (server/audit/service.ts), each with EXPLAIN ANALYZE. Run against a scratch database that has the application's
-- migrations applied, never against real data:
--   psql -d <scratch> -v ON_ERROR_STOP=1 -f scripts/bench/audit-1m.sql
-- The table it fills is emptied first.

\timing on
TRUNCATE audit_events;

-- A year of activity: 2,000 people, 100,000 records over 10 document types, 5,000 addresses; 85% data changes,
-- 10% sign-in and security, 3% exports, 2% administration.
INSERT INTO audit_events (id, occurred_at, category, actor_type, actor_id, actor_name, action, object_type, object_id,
                          object_label, changes, result, source, ip, user_agent, device_type, os, browser, session_id,
                          request_id)
SELECT lpad(n::text, 19, '0'),
       now() - (random() * interval '365 days'),
       c.category,
       'user',
       'u' || (1 + (random() * 1999)::int),
       'Người dùng',
       CASE c.category WHEN 'data' THEN 'record.update' WHEN 'security' THEN 'auth.signIn'
                       WHEN 'export' THEN 'record.export' ELSE 'user.update' END,
       'T' || (n % 10),
       'r' || (n % 100000),
       'SO-' || (n % 100000),
       '{"fields":{"qty":{"from":1,"to":2},"note":{"from":"a","to":"b"}}}'::json,
       CASE WHEN c.category = 'security' AND random() < 0.2 THEN 'denied' ELSE 'success' END,
       'ui',
       '10.' || (n % 20) || '.' || (n % 250) || '.' || (1 + n % 12),
       'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
       'desktop', 'Windows 10/11', 'Chrome 131.0',
       's' || (n % 50000),
       md5(n::text)
FROM generate_series(1, 1000000) AS n
CROSS JOIN LATERAL (
  SELECT CASE WHEN r < 0.85 THEN 'data' WHEN r < 0.95 THEN 'security' WHEN r < 0.98 THEN 'export' ELSE 'admin' END
         AS category
  FROM (SELECT random() + n * 0 AS r) AS draw
) AS c;
ANALYZE audit_events;
SELECT pg_size_pretty(pg_total_relation_size('audit_events')) AS total_size,
       pg_size_pretty(pg_indexes_size('audit_events')) AS index_size;

-- First page, no filter.
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM audit_events ORDER BY occurred_at DESC, id DESC LIMIT 51;

-- The history of one record (the record page's Lịch sử tab).
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM audit_events WHERE object_type = 'T3' AND object_id = 'r12343'
ORDER BY occurred_at DESC, id DESC LIMIT 51;

-- What one person did.
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM audit_events WHERE actor_id = 'u42' ORDER BY occurred_at DESC, id DESC LIMIT 51;

-- Failed sign-ins (the preset): a category scan filtered by action and result.
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM audit_events WHERE category = 'security' AND action = 'auth.signIn' AND result = 'denied'
ORDER BY occurred_at DESC, id DESC LIMIT 51;

-- Everything from one address.
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM audit_events WHERE ip = '10.3.103.4' ORDER BY occurred_at DESC, id DESC LIMIT 51;

-- A deep page: the cursor sits half a year back.
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM audit_events
WHERE occurred_at <= now() - interval '180 days'
  AND (occurred_at < now() - interval '180 days' OR id < '0000000000000500000')
ORDER BY occurred_at DESC, id DESC LIMIT 51;

-- One retention batch: 1,000 ids of a group past 300 days, then their delete.
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id FROM audit_events WHERE category = 'data' AND occurred_at < now() - interval '300 days' LIMIT 1000;
BEGIN;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
DELETE FROM audit_events WHERE id IN (
  SELECT id FROM audit_events WHERE category = 'data' AND occurred_at < now() - interval '300 days' LIMIT 1000);
ROLLBACK;

-- One write, as `record` does it.
EXPLAIN (ANALYZE, COSTS OFF)
INSERT INTO audit_events (id, occurred_at, category, actor_type, action, result, source)
VALUES ('9999999999999999999', now(), 'data', 'user', 'record.update', 'success', 'ui');

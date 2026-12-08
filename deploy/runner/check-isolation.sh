#!/bin/sh
# Proves the runner container cannot reach the application's internal services. Run on the host:
#   deploy/runner/check-isolation.sh
# Every line must read "blocked" (connection refused, timed out or name not found) except the last, the public address,
# which must answer. Targets: the services of erp-staging by name and by IP, the host through the bridge gateway, the
# host's public address and docker0.
set -eu
staging_ip() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "erp-staging-$1-1" 2>/dev/null || true; }
db="$(staging_ip db)"; redis="$(staging_ip redis)"; storage="$(staging_ip storage)"; app="$(staging_ip app)"
gw="$(docker network inspect erp-runner_net -f '{{(index .IPAM.Config 0).Gateway}}')"
public="$(ip -4 -o addr show eth0 | awk '{print $4}' | cut -d/ -f1 | head -1)"
docker exec -i erp-runner node - "$gw" "$public" "$db" "$redis" "$storage" "$app" <<'JS'
const net = require('node:net');
const dns = require('node:dns').promises;
const [gw, pub, db, redis, storage, app] = process.argv.slice(2);
const probe = (host, port) => new Promise((resolve) => {
  if (!host) return resolve('skipped (no such container)');
  const s = net.connect({ host, port, timeout: 2500 });
  s.on('connect', () => { s.destroy(); resolve('OPEN'); });
  s.on('timeout', () => { s.destroy(); resolve('blocked (timeout)'); });
  s.on('error', (e) => resolve(`blocked (${e.code})`));
});
(async () => {
  for (const name of ['db', 'redis', 'storage', 'app', 'erp-staging-db-1', 'erp-staging-app-1']) {
    try { await dns.lookup(name); console.log(`name ${name}: RESOLVES`); } catch (e) { console.log(`name ${name}: blocked (${e.code})`); }
  }
  const targets = [
    ['postgres by staging IP', db, 5432], ['redis by staging IP', redis, 6379], ['rustfs by staging IP', storage, 9000],
    ['app internal port by staging IP', app, 13000],
    ['postgres via gateway', gw, 5432], ['redis via gateway', gw, 6379], ['rustfs via gateway', gw, 9000],
    ['app published port 13400 via gateway', gw, 13400], ['app published port 13400 via public IP', pub, 13400],
    ['postgres via public IP', pub, 5432], ['redis via public IP', pub, 6379], ['rustfs via public IP', pub, 9000],
    ['dev redis 6479 via gateway', gw, 6479], ['host ssh via gateway', gw, 22], ['erpnext 8090 via gateway', gw, 8090],
    ['docker0 postgres', '172.17.0.1', 5432],
  ];
  for (const [label, host, port] of targets) console.log(`${label} (${host || '-'}:${port}): ${await probe(host, port)}`);
  console.log(`PUBLIC https ${pub}:443: ${await probe(pub, 443)}`);
})();
JS

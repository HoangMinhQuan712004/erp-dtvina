// The sign-in of the perf scripts. ADMIN_FILE=/srv/erp/staging/admin.txt (lines "username: x" and "password: y") reads that
// file; otherwise the dev `config.yml` initial admin is used. Never print what this returns.
import fs from 'node:fs';
import YAML from 'yaml';

export const loadAdmin = () => {
  const file = process.env.ADMIN_FILE;
  if (file) {
    const text = fs.readFileSync(file, 'utf8');
    const get = (key) => text.match(new RegExp(`^${key}:\\s*(.+?)\\s*$`, 'mu'))?.[1];
    return { username: get('username'), password: get('password') };
  }
  return YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
};

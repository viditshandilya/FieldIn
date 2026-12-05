// One-command first run:  npm run setup   (or  npm run local  = setup + start the site)
// 1) creates .env from .env.example with a fresh random JWT secret (never overwrites an existing .env)
// 2) starts the database (Docker) and waits until it accepts connections
// 3) creates the test database if it does not exist
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = (m) => console.log(m);
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', ...opts });

// ---- 1. .env ----
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) {
  say('[1/3] .env already exists, leaving it as it is.');
} else {
  let txt = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  const secret = crypto.randomBytes(48).toString('hex');
  if (!/^JWT_ACCESS_SECRET=.*$/m.test(txt)) throw new Error('.env.example has no JWT_ACCESS_SECRET line');
  txt = txt.replace(/^JWT_ACCESS_SECRET=.*$/m, `JWT_ACCESS_SECRET=${secret}`);
  fs.writeFileSync(envPath, txt);
  say('[1/3] Created .env with a new secret key (this file stays on your PC, it is git-ignored).');
}

// ---- 2. database ----
const docker = run('docker', ['--version']);
if (docker.status !== 0) {
  say('[2/3] Docker was not found. Install Docker Desktop, start it, then run  npm run setup  again.');
  say('      (Or point DATABASE_URL in .env at any PostgreSQL 14+ database you already have.)');
  process.exit(0);
}
const up = run('docker', ['compose', 'up', '-d', 'postgres', 'redis']);
if (up.status !== 0) {
  say('[2/3] Could not start the database. Is Docker Desktop open and fully started (green icon)?');
  say((up.stderr || '').split('\n').slice(-6).join('\n'));
  process.exit(1);
}
say('[2/3] Database containers started. Waiting until PostgreSQL is ready...');
let ready = false;
for (let i = 0; i < 40 && !ready; i++) {
  ready = run('docker', ['compose', 'exec', '-T', 'postgres', 'pg_isready', '-U', 'fieldin', '-d', 'fieldin']).status === 0;
  if (!ready) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
}
if (!ready) { say('      PostgreSQL did not become ready in 60 seconds. Run  docker compose logs postgres  to see why.'); process.exit(1); }

// ---- 3. test database (ignore "already exists") ----
const t = run('docker', ['compose', 'exec', '-T', 'postgres', 'createdb', '-U', 'fieldin', 'fieldin_test']);
say(t.status === 0 ? '[3/3] Created the test database.' : '[3/3] Test database already there.');

say('\nAll set. Now run:\n  npm run dev        (then open http://localhost:4000)\nFirst time only, make yourself admin:\n  npm run create-admin -- you@example.com 9876543210 "Your Name" "StrongPassw0rd"\n');

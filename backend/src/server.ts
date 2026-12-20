import cluster from 'node:cluster';
import { createApp } from './app.js';
import { env, isProd } from './config/env.js';
import { pool } from './config/db.js';
import { logger } from './config/logger.js';
import { runMigrations } from './utils/migrate.js';
import { sweepLapsed } from './services/bookingService.js';
import { purgeStale } from './services/maintenanceService.js';
import { rescueLegacyImages } from './services/mediaService.js';

// Multi-process mode: WORKERS=N runs N copies of the app on one machine so every CPU core is used,
// and if one worker ever crashes the others keep serving while it is restarted.
if (env.WORKERS > 1 && cluster.isPrimary) {
  await runMigrations(); // once, before any worker starts
  await rescueLegacyImages().catch((e) => logger.error(e, 'photo rescue failed')); // once: move old disk photos into the database
  logger.info(`primary ${process.pid}: starting ${env.WORKERS} workers`);
  for (let i = 0; i < env.WORKERS; i++) cluster.fork();
  cluster.on('exit', (w, code, sig) => {
    logger.error(`worker ${w.process.pid} died (${sig ?? code}); restarting`);
    setTimeout(() => cluster.fork(), 500);
  });
  const stop = () => { for (const w of Object.values(cluster.workers ?? {})) w?.process.kill('SIGTERM'); setTimeout(() => process.exit(0), 10_000).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
} else {
  await main();
}

async function main() {
  if (env.WORKERS <= 1) { await runMigrations(); await rescueLegacyImages().catch((e) => logger.error(e, 'photo rescue failed')); } // single-process mode migrates on boot so `npm run dev` just works
  if (isProd && env.PAYMENT_PROVIDER === 'mock') logger.warn('PAYMENT_PROVIDER=mock: payments are SIMULATED and no real money is collected.');
  const app = createApp();
  const server = app.listen(env.PORT, () => logger.info(`FieldIn API listening on :${env.PORT} (pid ${process.pid})`));
  // Load balancers (Render/AWS/Cloudflare) reuse connections for ~60s: keep ours open longer so they never hit a closed socket.
  server.keepAliveTimeout = 65_000; server.headersTimeout = 66_000; server.requestTimeout = 30_000;

  // Background jobs. An advisory lock makes sure only ONE process (out of any number of workers/servers) runs each job at a time.
  const every = (ms: number, lockId: number, name: string, job: () => Promise<unknown>) => setInterval(async () => {
    const c = await pool.connect().catch(() => null); if (!c) return;
    try {
      const got = (await c.query('SELECT pg_try_advisory_lock($1) AS ok', [lockId])).rows[0].ok;
      if (got) { try { await job(); } finally { await c.query('SELECT pg_advisory_unlock($1)', [lockId]); } }
    } catch (e) { logger.error(e, `${name} failed`); } finally { c.release(); }
  }, ms).unref();
  every(60_000, 727001, 'expiry sweep', sweepLapsed);      // release lapsed holds / refund unfilled splits
  every(3_600_000, 727002, 'housekeeping', purgeStale);    // delete expired tokens and old notifications

  // One bad request must never take the whole site down.
  process.on('unhandledRejection', (e) => logger.error(e as Error, 'unhandledRejection'));
  process.on('uncaughtException', (e) => { logger.fatal(e, 'uncaughtException'); setTimeout(() => process.exit(1), 100); }); // supervisor restarts us

  const shutdown = () => { server.close(() => pool.end().then(() => process.exit(0))); setTimeout(() => process.exit(0), 10_000).unref(); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
}

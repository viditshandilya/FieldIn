import os from 'node:os';
import { AppError } from './errors.js';

/**
 * Password hashing is deliberately slow (~250 ms of pure CPU). If 200 people sign in at the same instant (launch day,
 * a WhatsApp group link, a campus), unlimited parallel hashes eat every CPU core and starve the event loop: even
 * browsing a page stalls. This keeps a core free for normal traffic by running only a few hashes at a time, queueing
 * a bounded number, and answering a clear "busy, retry" instead of letting everything time out.
 */
const cores = os.availableParallelism?.() ?? os.cpus().length;
const MAX_ACTIVE = Math.max(1, Number(process.env.HASH_CONCURRENCY) || cores - 1);
const MAX_QUEUE = Number(process.env.HASH_QUEUE_MAX ?? 40);

let active = 0;
const waiting: Array<() => void> = [];

export const hashQueueStats = () => ({ active, waiting: waiting.length, maxActive: MAX_ACTIVE, maxQueue: MAX_QUEUE });

export async function withHashSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_ACTIVE) {
    if (waiting.length >= MAX_QUEUE) throw new AppError(503, 'BUSY', 'We are very busy right now. Please try again in a few seconds.');
    await new Promise<void>((resolve) => waiting.push(resolve)); // the finishing task hands its slot over, so `active` stays correct
  } else active++;
  try { return await fn(); }
  finally { const next = waiting.shift(); if (next) next(); else active--; }
}

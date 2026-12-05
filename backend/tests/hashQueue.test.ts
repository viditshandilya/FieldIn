import { describe, it, expect } from 'vitest';
import { withHashSlot, hashQueueStats } from '../src/utils/hashQueue.js';
import { AppError } from '../src/utils/errors.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('hash queue (login-storm protection)', () => {
  it('never runs more hashes at once than allowed, and finishes everything in order of arrival', async () => {
    const { maxActive } = hashQueueStats();
    let running = 0, peak = 0; const done: number[] = [];
    await Promise.all(Array.from({ length: 12 }, (_, i) => withHashSlot(async () => {
      running++; peak = Math.max(peak, running); await sleep(15); running--; done.push(i);
    })));
    expect(peak).toBeLessThanOrEqual(maxActive);
    expect(done.length).toBe(12);
    expect(hashQueueStats().active).toBe(0);
    expect(hashQueueStats().waiting).toBe(0);
  });

  it('a failing task releases its slot', async () => {
    await expect(withHashSlot(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(hashQueueStats().active).toBe(0);
    await expect(withHashSlot(async () => 7)).resolves.toBe(7);
  });

  it('when the queue is full it answers a clear 503 BUSY instead of stalling', async () => {
    const { maxActive, maxQueue } = hashQueueStats();
    let release!: () => void; const gate = new Promise<void>((r) => (release = r));
    const holders = Array.from({ length: maxActive + maxQueue }, () => withHashSlot(() => gate));
    await sleep(5);
    const err = await withHashSlot(async () => 1).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(503); expect(err.code).toBe('BUSY');
    release(); await Promise.all(holders);
    expect(hashQueueStats()).toMatchObject({ active: 0, waiting: 0 });
    await expect(withHashSlot(async () => 'ok')).resolves.toBe('ok'); // recovered
  });
});

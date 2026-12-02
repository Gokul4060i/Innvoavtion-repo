/** Post-response work (emails, notifications, alerts) is registered with Vercel's waitUntil. */
import { describe, it, expect, vi } from 'vitest';

const registered = [];
vi.mock('@vercel/functions', () => ({ waitUntil: (p) => registered.push(p), attachDatabasePool: () => {} }));

describe('keepAlive', () => {
  it('registers the promise with waitUntil and returns it', async () => {
    const { keepAlive } = await import('../src/utils/background.js');
    const p = keepAlive(Promise.resolve(42));
    expect(registered).toContain(p);
    expect(await p).toBe(42);
  });

  it('notify() keeps its database write and email alive after the response', async () => {
    const { notify, notifyStaff } = await import('../src/services/notify.js');
    const before = registered.length;
    notify(null, { type: 'x', title: 'y' });
    notifyStaff('orders.process', { type: 'x', title: 'y' }).catch(() => {});
    expect(registered.length).toBe(before + 2);
  });
});

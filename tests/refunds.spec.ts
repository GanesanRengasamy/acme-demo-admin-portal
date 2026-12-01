import request from 'supertest';
import { describe, expect, it, afterEach, beforeEach } from 'vitest';
import { createApp } from '../server/src/app.js';
import { orders } from '../server/src/orders.js';
import { getAuditEvents, setAuditWriter, toCents } from '../server/src/refunds.js';

const app = createApp();
let n = 0;
const key = () => `k-${++n}`;
// Each test takes fresh refundable orders because refunds mutate shared seed data.
const take = (count: number, status?: string) =>
  orders.filter((o) => (status ? o.status === status : o.status === 'paid' || o.status === 'shipped')).slice(0, count).map((o) => o.id);
const post = (ids: unknown, k: string | undefined = key()) => {
  const r = request(app).post('/orders/refunds').set('X-Agent-Id', 'agent-1');
  if (k) r.set('Idempotency-Key', k);
  return r.send({ orderIds: ids });
};

const snapshot = orders.map((o) => o.status);
beforeEach(() => orders.forEach((o, i) => (o.status = snapshot[i])));
afterEach(() => setAuditWriter(null));

describe('POST /orders/refunds', () => {
  it('refunds 50 orders; total equals sum in cents', async () => {
    const ids = take(50);
    const res = await post(ids);
    expect(res.status).toBe(200);
    expect(res.body.refunded).toHaveLength(50);
    const sum = res.body.refunded.reduce((a: number, r: { amountCents: number }) => a + r.amountCents, 0);
    expect(res.body.totalCents).toBe(sum);
    expect(orders.filter((o) => ids.includes(o.id)).every((o) => o.status === 'refunded')).toBe(true);
  });

  it('computes 10.10 x 3 as 3030 cents', () => {
    expect(toCents(10.1) * 3).toBe(3030);
  });

  it('rejects 0, 51 and duplicate ids with 400', async () => {
    const ids = [...take(50), 9999];
    expect((await post([])).status).toBe(400);
    expect((await post(ids)).status).toBe(400);
    expect((await post([ids[0], ids[0]])).status).toBe(400);
    expect(orders.find((o) => o.id === ids[0])!.status).not.toBe('refunded');
  });

  it('rejects ineligible or unknown orders with 409 and changes nothing', async () => {
    const [ok] = take(1);
    const [pending] = take(1, 'pending');
    const res = await post([ok, pending, 9999]);
    expect(res.status).toBe(409);
    expect(res.body.orderIds).toEqual([pending, 9999]);
    expect(orders.find((o) => o.id === ok)!.status).not.toBe('refunded');
  });

  it('requires an Idempotency-Key', async () => {
    expect((await post(take(1), '')).status).toBe(400);
  });

  it('replays the stored response without refunding or auditing again', async () => {
    const ids = take(2);
    const k = key();
    const first = await post(ids, k);
    const audits = getAuditEvents().length;
    const second = await post(ids, k);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(getAuditEvents().length).toBe(audits);
  });

  it('returns 422 when a key is reused with other ids', async () => {
    const [a, b] = take(2);
    const k = key();
    await post([a], k);
    expect((await post([b], k)).status).toBe(422);
    expect(orders.find((o) => o.id === b)!.status).not.toBe('refunded');
  });

  it('refunds once for concurrent same-key requests', async () => {
    const ids = take(3);
    const k = key();
    const before = getAuditEvents().length;
    const [r1, r2] = await Promise.all([post(ids, k), post(ids, k)]);
    expect(r1.status).toBe(200);
    expect(r2.body).toEqual(r1.body);
    expect(getAuditEvents().length - before).toBe(3);
  });

  it('rejects refunded orders under a new key with 409', async () => {
    const ids = take(1);
    await post(ids);
    expect((await post(ids)).status).toBe(409);
  });

  it('writes one complete audit event per order, none on rejection', async () => {
    const ids = take(2);
    const k = key();
    const before = getAuditEvents().length;
    await post([...ids, 9999]);
    expect(getAuditEvents().length).toBe(before);
    const res = await post(ids, k);
    const events = getAuditEvents().slice(before);
    expect(events).toHaveLength(2);
    for (const e of events) {
      expect(e).toMatchObject({ agentId: 'agent-1', idempotencyKey: k, batchId: res.body.batchId });
      expect(e.at).toBeTruthy();
      expect(e.amountCents).toBeGreaterThan(0);
    }
  });

  it('rolls back and returns 500 when the audit write fails', async () => {
    const ids = take(2);
    setAuditWriter(() => {
      throw new Error('disk');
    });
    const before = getAuditEvents().length;
    const res = await post(ids);
    expect(res.status).toBe(500);
    expect(getAuditEvents().length).toBe(before);
    expect(orders.find((o) => o.id === ids[0])!.status).not.toBe('refunded');
  });
});

import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';

let app: ReturnType<typeof createApp>;
beforeEach(() => {
  app = createApp();
});

const valid = { date: '2025-07-04', description: 'Picnic supplies', category: 'Food', amount: 42.5 };

describe('GET /expenses', () => {
  it('returns the seeded expenses, newest first', async () => {
    const res = await request(app).get('/expenses');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(60);
    expect(Object.keys(res.body[0]).sort()).toEqual(['amount', 'category', 'date', 'description', 'id']);
    const dates = res.body.map((e: { date: string }) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('filters by category and month', async () => {
    const res = await request(app).get('/expenses?category=Housing&month=2025-03');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: expect.any(Number), date: '2025-03-01', description: 'Rent', category: 'Housing', amount: 1200 }]);
  });

  it('treats empty filters as no filter', async () => {
    const res = await request(app).get('/expenses?category=&month=');
    expect(res.body).toHaveLength(60);
  });

  it.each([
    ['category=Rent', 'Invalid category'],
    ['month=2025-13', 'Invalid month'],
    ['month=March', 'Invalid month'],
  ])('returns 400 for %s', async (query, error) => {
    const res = await request(app).get(`/expenses?${query}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(error);
  });
});

describe('GET /expenses/summary', () => {
  it('totals all expenses by category and month', async () => {
    const [list, summary] = await Promise.all([request(app).get('/expenses'), request(app).get('/expenses/summary')]);
    const sum = list.body.reduce((s: number, e: { amount: number }) => s + e.amount, 0);
    expect(summary.status).toBe(200);
    expect(summary.body.count).toBe(60);
    expect(summary.body.total).toBeCloseTo(sum, 2);
    expect(summary.body.byMonth.map((m: { month: string }) => m.month)).toEqual(['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06']);
    const categoryTotal = summary.body.byCategory.reduce((s: number, c: { total: number }) => s + c.total, 0);
    expect(categoryTotal).toBeCloseTo(sum, 2);
    const totals = summary.body.byCategory.map((c: { total: number }) => c.total);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
  });

  it('limits totals to one month but keeps the full monthly trend', async () => {
    const res = await request(app).get('/expenses/summary?month=2025-02');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(10);
    expect(res.body.total).toBe(res.body.byMonth.find((m: { month: string }) => m.month === '2025-02').total);
    expect(res.body.byMonth).toHaveLength(6);
  });

  it('returns 400 for an invalid month', async () => {
    const res = await request(app).get('/expenses/summary?month=2025-1');
    expect(res.status).toBe(400);
  });
});

describe('expense CRUD', () => {
  it('creates, reads, updates and deletes an expense', async () => {
    const created = await request(app).post('/expenses').send(valid);
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: 61, ...valid });

    const fetched = await request(app).get('/expenses/61');
    expect(fetched.body).toEqual(created.body);

    const updated = await request(app).put('/expenses/61').send({ ...valid, amount: 10, category: 'Shopping' });
    expect(updated.status).toBe(200);
    expect(updated.body).toEqual({ id: 61, ...valid, amount: 10, category: 'Shopping' });

    const removed = await request(app).delete('/expenses/61');
    expect(removed.status).toBe(204);
    expect((await request(app).get('/expenses/61')).status).toBe(404);
  });

  it('counts a new expense in the summary', async () => {
    const before = await request(app).get('/expenses/summary?month=2025-07');
    expect(before.body.total).toBe(0);
    await request(app).post('/expenses').send(valid);
    const after = await request(app).get('/expenses/summary?month=2025-07');
    expect(after.body.total).toBe(42.5);
    expect(after.body.byCategory).toEqual([{ category: 'Food', total: 42.5 }]);
  });

  it('trims the description, rounds the amount and ignores a client id', async () => {
    const res = await request(app).post('/expenses').send({ ...valid, id: 1, description: '  Snacks  ', amount: 3.456 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 61, ...valid, description: 'Snacks', amount: 3.46 });
  });

  it.each([
    [{ description: '' }, 'description'],
    [{ description: 'x'.repeat(201) }, 'description'],
    [{ category: 'Pets' }, 'category'],
    [{ date: '2025-02-30' }, 'date'],
    [{ date: '04/07/2025' }, 'date'],
    [{ amount: 0 }, 'amount'],
    [{ amount: -5 }, 'amount'],
    [{ amount: '12' }, 'amount'],
    [{ amount: 1_000_001 }, 'amount'],
  ])('rejects %o', async (override, field) => {
    const res = await request(app).post('/expenses').send({ ...valid, ...override });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid expense');
    expect(res.body.details.some((d: string) => d.startsWith(field))).toBe(true);
  });

  it('returns 400 JSON for a malformed body', async () => {
    const res = await request(app).post('/expenses').set('Content-Type', 'application/json').send('{"amount":');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid request body');
  });

  it('validates updates and returns 404 for unknown ids', async () => {
    expect((await request(app).put('/expenses/1').send({ ...valid, amount: -1 })).status).toBe(400);
    expect((await request(app).put('/expenses/9999').send(valid)).status).toBe(404);
    expect((await request(app).delete('/expenses/9999')).status).toBe(404);
    expect((await request(app).get('/expenses/abc')).status).toBe(404);
  });
});

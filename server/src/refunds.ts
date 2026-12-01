import { randomUUID } from 'node:crypto';
import { orders } from './orders.js';

export const MAX_REFUND_ORDERS = 50;

export interface AuditEvent {
  id: string;
  orderId: number;
  amountCents: number;
  agentId: string;
  at: string;
  idempotencyKey: string;
  batchId: string;
}

export interface RefundBody {
  batchId: string;
  refunded: { id: number; amountCents: number }[];
  totalCents: number;
}

export interface RefundResult {
  status: number;
  body: RefundBody | { error: string; orderIds?: number[] };
}

export const toCents = (amount: number): number => Math.round(amount * 100);

const auditLog: AuditEvent[] = [];
const processed = new Map<string, { ids: number[]; result: RefundResult }>();

type AuditWriter = (events: AuditEvent[]) => void;
const defaultWriter: AuditWriter = (events) => {
  auditLog.push(...events);
};
let auditWriter: AuditWriter = defaultWriter;

export const getAuditEvents = (): readonly AuditEvent[] => auditLog;
export const setAuditWriter = (w: AuditWriter | null): void => {
  auditWriter = w ?? defaultWriter;
};

const sameIds = (a: number[], b: number[]) => a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i]);

// Fully synchronous on purpose: the single-threaded critical section makes
// concurrent same-key requests safe. Do not add `await` inside.
export function refundOrders(input: { ids: unknown; key: string | undefined; agentId: string | undefined }): RefundResult {
  const { ids, key, agentId } = input;
  if (!key) return { status: 400, body: { error: 'Idempotency-Key header is required' } };
  if (!agentId) return { status: 400, body: { error: 'X-Agent-Id header is required' } };
  if (!Array.isArray(ids) || !ids.every((i) => Number.isInteger(i))) return { status: 400, body: { error: 'orderIds must be an array of integers' } };
  const orderIds = ids as number[];

  const prior = processed.get(key);
  if (prior) {
    if (!sameIds(prior.ids, orderIds)) return { status: 422, body: { error: 'Idempotency-Key was used with different orderIds' } };
    return prior.result;
  }

  if (orderIds.length < 1 || orderIds.length > MAX_REFUND_ORDERS) return { status: 400, body: { error: `Provide between 1 and ${MAX_REFUND_ORDERS} orderIds` } };
  if (new Set(orderIds).size !== orderIds.length) return { status: 400, body: { error: 'orderIds must not contain duplicates' } };

  const selected = orderIds.map((id) => ({ id, order: orders.find((o) => o.id === id) }));
  const bad = selected.filter((s) => !s.order || (s.order.status !== 'paid' && s.order.status !== 'shipped')).map((s) => s.id);
  if (bad.length) return { status: 409, body: { error: 'Some orders cannot be refunded', orderIds: bad } };

  const batchId = randomUUID();
  const at = new Date().toISOString();
  const refunded = selected.map((s) => ({ id: s.id, amountCents: toCents(s.order!.total) }));
  const events: AuditEvent[] = refunded.map((r) => ({ id: randomUUID(), orderId: r.id, amountCents: r.amountCents, agentId, at, idempotencyKey: key, batchId }));

  const logLength = auditLog.length;
  try {
    auditWriter(events);
  } catch {
    auditLog.length = logLength;
    return { status: 500, body: { error: 'Audit failed; nothing was refunded' } };
  }
  for (const s of selected) s.order!.status = 'refunded';

  const result: RefundResult = { status: 200, body: { batchId, refunded, totalCents: refunded.reduce((n, r) => n + r.amountCents, 0) } };
  processed.set(key, { ids: orderIds, result });
  return result;
}

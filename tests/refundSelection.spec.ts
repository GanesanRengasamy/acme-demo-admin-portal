import { describe, expect, it } from 'vitest';
import { formatCents, refundButtonState, totalCents } from '../web/src/refundSelection.js';

describe('refund selection', () => {
  it('button state at 0, 1, 50 and 51', () => {
    expect(refundButtonState(0).enabled).toBe(false);
    expect(refundButtonState(1).enabled).toBe(true);
    expect(refundButtonState(50).enabled).toBe(true);
    const over = refundButtonState(51);
    expect(over.enabled).toBe(false);
    expect(over.message).toMatch(/50/);
  });

  it('totals in exact cents', () => {
    expect(totalCents([10.1, 10.1, 10.1])).toBe(3030);
    expect(formatCents(3030)).toBe('$30.30');
  });
});

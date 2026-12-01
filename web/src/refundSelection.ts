export const MAX_REFUND_ORDERS = 50;

export const totalCents = (totals: number[]): number => totals.reduce((n, t) => n + Math.round(t * 100), 0);

export const formatCents = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

export function refundButtonState(selected: number): { enabled: boolean; message: string | null } {
  if (selected > MAX_REFUND_ORDERS) return { enabled: false, message: `You can refund at most ${MAX_REFUND_ORDERS} orders at once.` };
  return { enabled: selected >= 1, message: null };
}

import { ColumnDirective, ColumnsDirective, Filter, GridComponent, Inject, Page, Sort } from '@syncfusion/ej2-react-grids';
import { useEffect, useRef, useState } from 'react';
import { formatCents, refundButtonState, totalCents } from './refundSelection';

interface Order {
  id: number;
  customer: string;
  email: string;
  total: number;
  status: string;
  createdAt: string;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<number, number>>(new Map());
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const gridRef = useRef<GridComponent>(null);
  // One key per confirmed action; kept for retries, cleared on success or cancel.
  const keyRef = useRef<string | null>(null);

  const load = () =>
    fetch('/api/orders')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: Order[]) => setOrders(data.map((o) => ({ ...o, createdAt: new Date(o.createdAt) as unknown as string }))))
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  const updateSelection = (rows: Order[], add: boolean) =>
    setSelected((prev) => {
      const next = new Map(prev);
      rows.forEach((r) => (add ? next.set(r.id, r.total) : next.delete(r.id)));
      return next;
    });

  const button = refundButtonState(selected.size);
  const shownTotal = totalCents([...selected.values()]);

  const confirm = async () => {
    keyRef.current ??= crypto.randomUUID();
    try {
      const res = await fetch('/api/orders/refunds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': keyRef.current, 'X-Agent-Id': 'support-agent' },
        body: JSON.stringify({ orderIds: [...selected.keys()] }),
      });
      const body = await res.json();
      if (res.ok) {
        const note = body.totalCents !== shownTotal ? ` (server total ${formatCents(body.totalCents)} differs from the ${formatCents(shownTotal)} shown)` : '';
        setMessage(`Refunded ${body.refunded.length} orders, total ${formatCents(body.totalCents)}${note}.`);
        keyRef.current = null;
        setSelected(new Map());
        setConfirming(false);
        await load();
      } else if (res.status === 409) {
        setMessage(`Nothing was refunded. These orders cannot be refunded: ${body.orderIds.join(', ')}.`);
        keyRef.current = null;
        setConfirming(false);
      } else {
        setMessage(`Refund failed: ${body.error}. You can retry safely.`);
      }
    } catch {
      setMessage('Network error. You can retry safely.');
    }
  };

  return (
    <section>
      <h2>Orders</h2>
      {error && <p role="alert">Could not load orders: {error}</p>}
      <button type="button" disabled={!button.enabled} onClick={() => { keyRef.current = null; setConfirming(true); }}>
        Refund selected ({selected.size})
      </button>
      {button.message && <p role="alert">{button.message}</p>}
      {message && <p role="status">{message}</p>}
      {confirming && (
        <div role="dialog" aria-modal="true" aria-label="Confirm refund">
          <p>
            Refund {selected.size} orders for a total of {formatCents(shownTotal)}?
          </p>
          <button type="button" onClick={confirm}>Confirm</button>
          <button type="button" onClick={() => { keyRef.current = null; setConfirming(false); }}>Cancel</button>
        </div>
      )}
      <GridComponent ref={gridRef} dataSource={orders} allowPaging allowSorting allowFiltering pageSettings={{ pageSize: 15 }} filterSettings={{ type: 'Menu' }}
        selectionSettings={{ checkboxOnly: true, persistSelection: true }}
        rowSelected={(e) => updateSelection(([] as Order[]).concat(e.data as Order | Order[]), true)}
        rowDeselected={(e) => updateSelection(([] as Order[]).concat(e.data as Order | Order[]), false)}>
        <ColumnsDirective>
          <ColumnDirective type="checkbox" width="50" />
          <ColumnDirective field="id" headerText="ID" width="80" textAlign="Right" isPrimaryKey />
          <ColumnDirective field="customer" headerText="Customer" width="160" />
          <ColumnDirective field="email" headerText="Email" width="240" />
          <ColumnDirective field="total" headerText="Total" width="110" format="C2" type="number" textAlign="Right" />
          <ColumnDirective field="status" headerText="Status" width="120" />
          <ColumnDirective field="createdAt" headerText="Created" width="140" type="date" format="yMd" />
        </ColumnsDirective>
        <Inject services={[Page, Sort, Filter]} />
      </GridComponent>
    </section>
  );
}

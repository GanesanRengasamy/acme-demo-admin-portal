import { useState } from 'react';
import ExpensesPage from './ExpensesPage';
import OrdersPage from './OrdersPage';

const tabs = [
  { id: 'expenses', label: 'Expenses' },
  { id: 'orders', label: 'Orders' },
] as const;

export default function App() {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('expenses');

  return (
    <main>
      <h1>Acme Admin Portal</h1>
      <nav className="tabs" aria-label="Sections">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? 'tab active' : 'tab'} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      {tab === 'expenses' ? <ExpensesPage /> : <OrdersPage />}
    </main>
  );
}

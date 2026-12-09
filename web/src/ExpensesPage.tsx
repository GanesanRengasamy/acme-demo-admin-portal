import { ColumnDirective, ColumnsDirective, GridComponent, Inject, Page, Sort } from '@syncfusion/ej2-react-grids';
import { FormEvent, useEffect, useState } from 'react';

const categories = ['Housing', 'Food', 'Transport', 'Utilities', 'Health', 'Entertainment', 'Shopping', 'Other'];

interface Expense {
  id: number;
  date: string;
  description: string;
  category: string;
  amount: number;
}

interface Summary {
  total: number;
  count: number;
  byCategory: { category: string; total: number }[];
  byMonth: { month: string; total: number }[];
}

interface FormState {
  date: string;
  description: string;
  category: string;
  amount: string;
}

const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const emptyForm = (): FormState => ({ date: today(), description: '', category: 'Food', amount: '' });

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' } });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body.details?.join('; ') ?? body.error ?? `HTTP ${r.status}`);
  }
  return (r.status === 204 ? undefined : r.json()) as T;
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [month, setMonth] = useState('');
  const [category, setCategory] = useState('');
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (month) params.set('month', month);
    if (category) params.set('category', category);
    const summaryParams = month ? `?month=${encodeURIComponent(month)}` : '';
    Promise.all([api<Expense[]>(`/api/expenses?${params}`), api<Summary>(`/api/expenses/summary${summaryParams}`)])
      .then(([list, s]) => {
        setExpenses(list);
        setSummary(s);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [month, category, version]);

  const update = (field: keyof FormState) => (e: { target: { value: string } }) => setForm({ ...form, [field]: e.target.value });

  const resetForm = () => {
    setForm(emptyForm());
    setEditingId(null);
    setFormError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const body = JSON.stringify({ ...form, amount: Number(form.amount) });
      if (editingId === null) await api('/api/expenses', { method: 'POST', body });
      else await api(`/api/expenses/${editingId}`, { method: 'PUT', body });
      resetForm();
      setVersion((v) => v + 1);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (expense: Expense) => {
    setEditingId(expense.id);
    setForm({ date: expense.date, description: expense.description, category: expense.category, amount: String(expense.amount) });
    setFormError(null);
  };

  const remove = async (expense: Expense) => {
    if (!window.confirm(`Delete "${expense.description}" (${money.format(expense.amount)})?`)) return;
    try {
      await api(`/api/expenses/${expense.id}`, { method: 'DELETE' });
      if (editingId === expense.id) resetForm();
      setVersion((v) => v + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const topCategory = summary?.byCategory[0];
  const maxCategory = Math.max(1, ...(summary?.byCategory.map((c) => c.total) ?? []));
  const maxMonth = Math.max(1, ...(summary?.byMonth.map((m) => m.total) ?? []));

  const actionsTemplate = (props: Expense) => (
    <div className="row-actions">
      <button type="button" className="btn btn-small" onClick={() => startEdit(props)} aria-label={`Edit ${props.description}`}>
        Edit
      </button>
      <button type="button" className="btn btn-small btn-danger" onClick={() => remove(props)} aria-label={`Delete ${props.description}`}>
        Delete
      </button>
    </div>
  );

  return (
    <section className="expenses">
      <div className="toolbar">
        <h2>Expenses</h2>
        <div className="filters">
          <label>
            Month
            <select value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All time</option>
              {summary?.byMonth.map((m) => (
                <option key={m.month} value={m.month}>
                  {monthLabel(m.month)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {error && (
        <p role="alert" className="alert">
          Could not load expenses: {error}
        </p>
      )}

      <div className="cards">
        <div className="card">
          <span className="card-label">Total spent</span>
          <span className="card-value">{money.format(summary?.total ?? 0)}</span>
        </div>
        <div className="card">
          <span className="card-label">Expenses</span>
          <span className="card-value">{summary?.count ?? 0}</span>
        </div>
        <div className="card">
          <span className="card-label">Average expense</span>
          <span className="card-value">{money.format(summary && summary.count ? summary.total / summary.count : 0)}</span>
        </div>
        <div className="card">
          <span className="card-label">Top category</span>
          <span className="card-value">{topCategory ? topCategory.category : '—'}</span>
        </div>
      </div>

      <div className="panels">
        <div className="panel">
          <h3>By category{month && ` · ${monthLabel(month)}`}</h3>
          {summary?.byCategory.length ? (
            <ul className="bars">
              {summary.byCategory.map((c) => (
                <li key={c.category}>
                  <span className="bar-label">{c.category}</span>
                  <span className="bar-track">
                    <span className="bar-fill" style={{ width: `${(c.total / maxCategory) * 100}%` }} />
                  </span>
                  <span className="bar-value">{money.format(c.total)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No expenses in this period.</p>
          )}
        </div>
        <div className="panel">
          <h3>Monthly spending</h3>
          <ul className="bars">
            {summary?.byMonth.map((m) => (
              <li key={m.month} className={m.month === month ? 'selected' : undefined}>
                <span className="bar-label">{monthLabel(m.month)}</span>
                <span className="bar-track">
                  <span className="bar-fill bar-fill-alt" style={{ width: `${(m.total / maxMonth) * 100}%` }} />
                </span>
                <span className="bar-value">{money.format(m.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <form className="panel expense-form" onSubmit={submit} aria-label={editingId === null ? 'Add expense' : 'Edit expense'}>
        <h3>{editingId === null ? 'Add expense' : 'Edit expense'}</h3>
        <div className="form-row">
          <label>
            Date
            <input type="date" required value={form.date} onChange={update('date')} />
          </label>
          <label className="grow">
            Description
            <input type="text" required maxLength={200} placeholder="e.g. Groceries" value={form.description} onChange={update('description')} />
          </label>
          <label>
            Category
            <select value={form.category} onChange={update('category')}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Amount
            <input type="number" required min="0.01" max="1000000" step="0.01" placeholder="0.00" value={form.amount} onChange={update('amount')} />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {editingId === null ? 'Add' : 'Save'}
            </button>
            {editingId !== null && (
              <button type="button" className="btn" onClick={resetForm}>
                Cancel
              </button>
            )}
          </div>
        </div>
        {formError && (
          <p role="alert" className="alert">
            {formError}
          </p>
        )}
      </form>

      <GridComponent dataSource={expenses} allowPaging allowSorting pageSettings={{ pageSize: 10 }}>
        <ColumnsDirective>
          <ColumnDirective field="date" headerText="Date" width="120" />
          <ColumnDirective field="description" headerText="Description" width="220" />
          <ColumnDirective field="category" headerText="Category" width="140" />
          <ColumnDirective field="amount" headerText="Amount" width="120" format="C2" type="number" textAlign="Right" />
          <ColumnDirective headerText="Actions" width="150" template={actionsTemplate} allowSorting={false} />
        </ColumnsDirective>
        <Inject services={[Page, Sort]} />
      </GridComponent>
    </section>
  );
}

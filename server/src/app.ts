import cors from 'cors';
import express from 'express';
import { createExpenseStore, ExpenseCategory, expenseCategories, monthPattern, parseExpenseInput } from './expenses.js';
import { orders, OrderStatus } from './orders.js';

const validStatuses: OrderStatus[] = ['pending', 'paid', 'shipped', 'cancelled'];

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  app.get('/orders', (req, res) => {
    const statusQuery = req.query.status;
    if (statusQuery !== undefined && statusQuery !== '') {
      if (typeof statusQuery !== 'string' || !validStatuses.includes(statusQuery as OrderStatus)) {
        res.status(400).json({ error: 'Invalid status' });
        return;
      }
      const filtered = orders.filter((o) => o.status === statusQuery);
      res.json(filtered);
      return;
    }
    res.json(orders);
  });

  app.get('/orders/:id', (req, res) => {
    const order = orders.find((o) => String(o.id) === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    res.json(order);
  });

  const expenses = createExpenseStore();

  const parseId = (raw: string) => (/^\d+$/.test(raw) ? Number(raw) : NaN);

  // Returns the month query value, null when absent, or false when invalid.
  const readMonth = (value: unknown): string | null | false => {
    if (value === undefined || value === '') return null;
    return typeof value === 'string' && monthPattern.test(value) ? value : false;
  };

  app.get('/expenses', (req, res) => {
    const { category } = req.query;
    if (category !== undefined && category !== '' && (typeof category !== 'string' || !expenseCategories.includes(category as ExpenseCategory))) {
      res.status(400).json({ error: 'Invalid category' });
      return;
    }
    const month = readMonth(req.query.month);
    if (month === false) {
      res.status(400).json({ error: 'Invalid month' });
      return;
    }
    res.json(expenses.list({ category: (category || undefined) as ExpenseCategory | undefined, month: month ?? undefined }));
  });

  app.get('/expenses/summary', (req, res) => {
    const month = readMonth(req.query.month);
    if (month === false) {
      res.status(400).json({ error: 'Invalid month' });
      return;
    }
    res.json(expenses.summary(month ?? undefined));
  });

  app.get('/expenses/:id', (req, res) => {
    const expense = expenses.get(parseId(req.params.id));
    if (!expense) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    res.json(expense);
  });

  app.post('/expenses', (req, res) => {
    const parsed = parseExpenseInput(req.body);
    if ('errors' in parsed) {
      res.status(400).json({ error: 'Invalid expense', details: parsed.errors });
      return;
    }
    res.status(201).json(expenses.create(parsed.value));
  });

  app.put('/expenses/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!expenses.get(id)) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    const parsed = parseExpenseInput(req.body);
    if ('errors' in parsed) {
      res.status(400).json({ error: 'Invalid expense', details: parsed.errors });
      return;
    }
    res.json(expenses.update(id, parsed.value));
  });

  app.delete('/expenses/:id', (req, res) => {
    if (!expenses.remove(parseId(req.params.id))) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    res.status(204).end();
  });

  // Malformed or oversized JSON bodies: answer with JSON instead of Express's HTML error page.
  app.use((err: { status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err.status === 400 || err.status === 413) {
      res.status(err.status).json({ error: 'Invalid request body' });
      return;
    }
    next(err);
  });

  return app;
}

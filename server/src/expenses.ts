export const expenseCategories = ['Housing', 'Food', 'Transport', 'Utilities', 'Health', 'Entertainment', 'Shopping', 'Other'] as const;

export type ExpenseCategory = (typeof expenseCategories)[number];

export interface Expense {
  id: number;
  date: string; // YYYY-MM-DD
  description: string;
  category: ExpenseCategory;
  amount: number;
}

export type ExpenseInput = Omit<Expense, 'id'>;

export interface ExpenseSummary {
  total: number;
  count: number;
  byCategory: { category: ExpenseCategory; total: number }[];
  byMonth: { month: string; total: number }[];
}

const roundMoney = (n: number) => Math.round(n * 100) / 100;

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
export const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

function isValidDate(value: string) {
  if (!datePattern.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// Validates a request body and returns either the clean input or a list of errors.
// Only known fields are copied, so clients cannot set the id.
export function parseExpenseInput(body: unknown): { value: ExpenseInput } | { errors: string[] } {
  const errors: string[] = [];
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;

  const description = typeof b.description === 'string' ? b.description.trim() : '';
  if (description.length === 0 || description.length > 200) errors.push('description must be 1-200 characters');

  if (typeof b.category !== 'string' || !expenseCategories.includes(b.category as ExpenseCategory)) {
    errors.push(`category must be one of: ${expenseCategories.join(', ')}`);
  }

  if (typeof b.date !== 'string' || !isValidDate(b.date)) errors.push('date must be a valid YYYY-MM-DD date');

  const amount = b.amount;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    errors.push('amount must be a number greater than 0 and at most 1000000');
  }

  if (errors.length > 0) return { errors };
  return {
    value: {
      description,
      category: b.category as ExpenseCategory,
      date: b.date as string,
      amount: roundMoney(amount as number),
    },
  };
}

const seedDescriptions: Record<ExpenseCategory, string[]> = {
  Housing: ['Rent'],
  Food: ['Groceries', 'Lunch out', 'Coffee', 'Dinner with friends'],
  Transport: ['Fuel', 'Train ticket', 'Taxi'],
  Utilities: ['Electricity bill', 'Internet', 'Phone plan'],
  Health: ['Pharmacy', 'Gym membership'],
  Entertainment: ['Cinema', 'Streaming subscription', 'Concert'],
  Shopping: ['Clothes', 'Books', 'Household items'],
  Other: ['Gift', 'Charity donation'],
};

// Deterministic seed data: six months of expenses in 2025.
function seedExpenses(): Expense[] {
  const expenses: Expense[] = [];
  let id = 1;
  for (let month = 1; month <= 6; month++) {
    const mm = String(month).padStart(2, '0');
    expenses.push({ id: id++, date: `2025-${mm}-01`, description: 'Rent', category: 'Housing', amount: 1200 });
    for (let i = 0; i < 9; i++) {
      const category = expenseCategories[1 + ((month * 3 + i) % (expenseCategories.length - 1))];
      const names = seedDescriptions[category];
      const day = String(2 + ((i * 3 + month) % 26)).padStart(2, '0');
      expenses.push({
        id: id++,
        date: `2025-${mm}-${day}`,
        description: names[(month + i) % names.length],
        category,
        amount: roundMoney(8 + ((id * 37) % 140) + ((id * 13) % 100) / 100),
      });
    }
  }
  return expenses;
}

export function createExpenseStore(initial: Expense[] = seedExpenses()) {
  const expenses = initial.map((e) => ({ ...e }));
  let nextId = expenses.reduce((max, e) => Math.max(max, e.id), 0) + 1;

  const byDateDesc = (a: Expense, b: Expense) => b.date.localeCompare(a.date) || b.id - a.id;

  return {
    list(filter: { category?: ExpenseCategory; month?: string } = {}) {
      return expenses
        .filter((e) => (!filter.category || e.category === filter.category) && (!filter.month || e.date.startsWith(filter.month)))
        .sort(byDateDesc);
    },
    get(id: number) {
      return expenses.find((e) => e.id === id);
    },
    create(input: ExpenseInput) {
      const expense: Expense = { id: nextId++, ...input };
      expenses.push(expense);
      return expense;
    },
    update(id: number, input: ExpenseInput) {
      const expense = expenses.find((e) => e.id === id);
      if (!expense) return undefined;
      Object.assign(expense, input);
      return expense;
    },
    remove(id: number) {
      const index = expenses.findIndex((e) => e.id === id);
      if (index === -1) return false;
      expenses.splice(index, 1);
      return true;
    },
    summary(month?: string): ExpenseSummary {
      const inMonth = month ? expenses.filter((e) => e.date.startsWith(month)) : expenses;
      const byCategory = expenseCategories
        .map((category) => ({
          category,
          total: roundMoney(inMonth.filter((e) => e.category === category).reduce((s, e) => s + e.amount, 0)),
        }))
        .filter((c) => c.total > 0)
        .sort((a, b) => b.total - a.total);

      const months = new Map<string, number>();
      for (const e of expenses) months.set(e.date.slice(0, 7), (months.get(e.date.slice(0, 7)) ?? 0) + e.amount);
      const byMonth = [...months.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([m, total]) => ({ month: m, total: roundMoney(total) }));

      return {
        total: roundMoney(inMonth.reduce((s, e) => s + e.amount, 0)),
        count: inMonth.length,
        byCategory,
        byMonth,
      };
    },
  };
}

export type ExpenseStore = ReturnType<typeof createExpenseStore>;

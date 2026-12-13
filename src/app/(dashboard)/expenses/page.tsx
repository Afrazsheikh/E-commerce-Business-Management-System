import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { ExpensesClient } from '@/components/expenses/expenses-client';
import type { Expense, Marketplace } from '@/types/database';

export default async function ExpensesPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [expenses, marketplaces] = await Promise.all([
    findAllClean<Expense>(db, 'expenses', { owner_id: user.id }, { expense_date: -1 }),
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }, { name: 1 }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Business Expenses</h1>
        <p className="text-sm text-slate-500">
          Track packaging, ads, warehouse rent, labour, and software. Recoverable ITC GST is separated automatically from P&L operating cost.
        </p>
      </div>

      <ExpensesClient expenses={expenses} marketplaces={marketplaces} />
    </div>
  );
}

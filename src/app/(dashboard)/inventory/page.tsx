import { redirect } from 'next/navigation';
import Link from 'next/link';
import { History } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { getInventoryStockSummaries } from '@/lib/mongodb/bootstrap';
import { Button } from '@/components/ui/button';
import { InventoryClient } from '@/components/inventory/inventory-client';
import type { Warehouse } from '@/types/database';

export default async function InventoryPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [stockSummary, warehouses] = await Promise.all([
    getInventoryStockSummaries(db, user.id),
    findAllClean<Warehouse>(db, 'warehouses', { owner_id: user.id, is_active: true }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Inventory Ledger</h1>
          <p className="text-sm text-slate-500">
            Real-time Sellable, Reserved, Damaged, and Missing stock computed from immutable ledger movements.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/inventory/history">
            <History className="h-4 w-4" />
            Movement History
          </Link>
        </Button>
      </div>

      <InventoryClient items={stockSummary} warehouses={warehouses} />
    </div>
  );
}

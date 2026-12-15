import { redirect } from 'next/navigation';
import Link from 'next/link';
import { BellRing, FileUp, Plus, RefreshCw } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { Button } from '@/components/ui/button';
import { OrdersClient } from '@/components/orders/orders-client';
import type { Marketplace, Order, OrderItem } from '@/types/database';

export default async function OrdersPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [orders, orderItems, marketplaces] = await Promise.all([
    findAllClean<Order>(
      db,
      'orders',
      { owner_id: user.id, is_deleted: { $ne: true } },
      { order_date: -1, created_at: -1 }
    ),
    findAllClean<OrderItem>(db, 'order_items', { owner_id: user.id }),
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Orders</h1>
          <p className="text-sm text-slate-500">
            Manage Meesho, Flipkart & Amazon orders with cost snapshots, GST splits, and custom fee overrides.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/delivery-check">
              <BellRing className="h-4 w-4 text-amber-600" />
              Delivery Check
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/orders/sync-status">
              <RefreshCw className="h-4 w-4 text-emerald-600" />
              Sync Status CSV
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/orders/import-labels">
              <FileUp className="h-4 w-4 text-blue-600" />
              Bulk Upload Label PDF
            </Link>
          </Button>
          <Button asChild variant="primary">
            <Link href="/orders/new">
              <Plus className="h-4 w-4" />
              New Manual Order
            </Link>
          </Button>
        </div>
      </div>

      <OrdersClient orders={orders} orderItems={orderItems} marketplaces={marketplaces} />
    </div>
  );
}

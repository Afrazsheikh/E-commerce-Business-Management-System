import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { NewReturnForm } from '@/components/returns/new-return-form';
import type { Marketplace, Order, OrderItem } from '@/types/database';

export default async function NewReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ orderId?: string }>;
}) {
  const { orderId } = await searchParams;
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [orders, orderItems, marketplaces] = await Promise.all([
    findAllClean<Order>(
      db,
      'orders',
      { owner_id: user.id, is_deleted: { $ne: true }, order_status: { $ne: 'cancelled' } },
      { order_date: -1 }
    ),
    findAllClean<OrderItem>(db, 'order_items', { owner_id: user.id }),
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }),
  ]);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <Link
          href="/returns"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Returns & RTO
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Log Customer Return / RTO / Claim
        </h1>
        <p className="text-sm text-slate-500">
          Link the return to its original order. Inventory is only restored after physical receipt and inspection.
        </p>
      </div>

      <NewReturnForm
        orders={orders}
        orderItems={orderItems}
        marketplaces={marketplaces}
        preselectedOrderId={orderId}
      />
    </div>
  );
}

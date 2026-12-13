import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { DeliveryCheckClient } from '@/components/orders/delivery-check-client';
import type { Marketplace, Order, OrderItem } from '@/types/database';

export default async function DeliveryCheckPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [orders, orderItems, marketplaces] = await Promise.all([
    findAllClean<Order>(
      db,
      'orders',
      {
        owner_id: user.id,
        is_deleted: { $ne: true },
        order_status: { $in: ['new', 'confirmed', 'packed', 'shipped'] },
      },
      { order_date: 1 }
    ),
    findAllClean<OrderItem>(db, 'order_items', { owner_id: user.id }),
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Delivery Reminder Stack (Location-wise)
        </h1>
        <p className="text-sm text-slate-500">
          Orders 4+ days old appear at the top grouped by delivery location. Confirm whether each order was delivered, still in transit, RTO, or customer returned.
        </p>
      </div>

      <DeliveryCheckClient
        orders={orders}
        orderItems={orderItems}
        marketplaces={marketplaces}
      />
    </div>
  );
}

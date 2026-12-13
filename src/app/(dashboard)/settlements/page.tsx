import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { SettlementsClient } from '@/components/settlements/settlements-client';
import type { Marketplace, Order, OrderItem, Settlement } from '@/types/database';

export default async function SettlementsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [settlements, marketplaces, unsettledOrders, orderItems] = await Promise.all([
    findAllClean<Settlement>(db, 'settlements', { owner_id: user.id }, { settlement_date: -1 }),
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }, { name: 1 }),
    findAllClean<Order>(
      db,
      'orders',
      {
        owner_id: user.id,
        settlement_status: 'unsettled',
        order_status: { $in: ['delivered', 'customer_returned'] },
      },
      { order_date: -1 }
    ),
    findAllClean<OrderItem>(db, 'order_items', { owner_id: user.id }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Marketplace Settlements
        </h1>
        <p className="text-sm text-slate-500">
          Reconcile Meesho, Flipkart & Amazon bank payouts, TDS/TCS, and unsettled orders. Settlements track cash flow without double-counting P&L revenue.
        </p>
      </div>

      <SettlementsClient
        settlements={settlements}
        marketplaces={marketplaces}
        unsettledOrders={unsettledOrders}
        orderItems={orderItems}
      />
    </div>
  );
}

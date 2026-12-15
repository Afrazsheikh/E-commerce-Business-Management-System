import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean, findOneClean } from '@/lib/mongodb/client';
import { DeliveryCheckClient } from '@/components/orders/delivery-check-client';
import { Button } from '@/components/ui/button';
import type { BusinessProfile, Marketplace, Order, OrderItem } from '@/types/database';

export default async function DeliveryCheckPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [orders, orderItems, marketplaces, profile] = await Promise.all([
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
    findOneClean<BusinessProfile>(db, 'profiles', { id: user.id }),
  ]);

  const hasTrackingApi = Boolean(
    profile?.ship24_api_key?.trim() ||
      profile?.delhivery_api_token?.trim() ||
      process.env.SHIP24_API_KEY?.trim() ||
      process.env.DELHIVERY_API_TOKEN?.trim()
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Delivery Reminder Stack
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            Orders 4+ days old are stacked at the top by city &amp; pincode. Sync live courier status or confirm directly with one tap.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="w-full sm:w-auto shrink-0">
          <Link href="/orders/sync-status">
            <RefreshCw className="h-3.5 w-3.5 text-indigo-600" />
            Sync Status CSV (Free)
          </Link>
        </Button>
      </div>

      <DeliveryCheckClient
        orders={orders}
        orderItems={orderItems}
        marketplaces={marketplaces}
        hasTrackingApi={hasTrackingApi}
      />
    </div>
  );
}

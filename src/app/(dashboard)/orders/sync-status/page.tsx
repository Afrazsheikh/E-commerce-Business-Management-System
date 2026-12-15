import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { StatusSyncClient } from '@/components/orders/status-sync-client';

export default async function OrderStatusSyncPage() {
  const { user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <Link
          href="/delivery-check"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Delivery Stack
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Auto-Sync Order Statuses (CSV / Excel)
        </h1>
        <p className="text-sm text-slate-500">
          Upload your Meesho, Flipkart, or Amazon Orders report to automatically update Delivered, In Transit, RTO, and Customer Return statuses in bulk at zero API cost.
        </p>
      </div>

      <StatusSyncClient />
    </div>
  );
}

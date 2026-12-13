import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean, findOneClean } from '@/lib/mongodb/client';
import { RETURN_TYPE_LABELS } from '@/lib/accounting/constants';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { ReturnDetailClient } from '@/components/returns/return-detail-client';
import { DeleteReturnButton } from '@/components/returns/delete-return-button';
import { Badge } from '@/components/ui/badge';
import type { Order, ReturnClaim, ReturnItem, ReturnRecord } from '@/types/database';

export default async function ReturnDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [retRecord, items, claims] = await Promise.all([
    findOneClean<ReturnRecord>(db, 'returns', { id, owner_id: user.id }),
    findAllClean<ReturnItem>(db, 'return_items', { return_id: id, owner_id: user.id }),
    findAllClean<ReturnClaim>(db, 'return_claims', { return_id: id, owner_id: user.id }),
  ]);

  if (!retRecord) notFound();

  const order = await findOneClean<Order>(db, 'orders', {
    id: retRecord.order_id,
    owner_id: user.id,
  });

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <Link
          href="/returns"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Returns & RTO
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {retRecord.return_number}
            </h1>
            <Badge variant={retRecord.return_type === 'rto' ? 'pending' : 'loss'}>
              {RETURN_TYPE_LABELS[retRecord.return_type] || retRecord.return_type}
            </Badge>
            <Badge variant={retRecord.inspection_status === 'inspected' ? 'profit' : 'pending'}>
              {retRecord.inspection_status}
            </Badge>
          </div>
          <DeleteReturnButton
            returnId={retRecord.id}
            returnNumber={retRecord.return_number}
            redirectToList
            variant="outline"
            label="Delete Return"
          />
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Order: {order?.marketplace_order_id} ({order?.marketplace_name}) · Return Date:{' '}
          {formatDateIN(retRecord.return_date)} · Return Shipping:{' '}
          {formatINR(retRecord.return_shipping_fee)}
        </p>
      </div>

      <ReturnDetailClient retRecord={retRecord} items={items} claims={claims} />
    </div>
  );
}

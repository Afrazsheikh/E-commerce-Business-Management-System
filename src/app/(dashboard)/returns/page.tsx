import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Plus, RotateCcw } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { CONDITION_LABELS, RETURN_TYPE_LABELS } from '@/lib/accounting/constants';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/shared/empty-state';
import { DeleteReturnButton } from '@/components/returns/delete-return-button';
import type { Order, ReturnItem, ReturnRecord } from '@/types/database';

export default async function ReturnsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [retList, itemList, orders] = await Promise.all([
    findAllClean<ReturnRecord>(db, 'returns', { owner_id: user.id }, { return_date: -1 }),
    findAllClean<ReturnItem>(db, 'return_items', { owner_id: user.id }),
    findAllClean<Order>(db, 'orders', { owner_id: user.id }),
  ]);

  const orderMap = new Map(orders.map((o) => [o.id, o]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Returns & RTO</h1>
          <p className="text-sm text-slate-500">
            Track customer returns, RTOs, wrong/empty box returns, physical inspection, and stock restoration.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/claims">View Claims</Link>
          </Button>
          <Button asChild variant="primary">
            <Link href="/returns/new">
              <Plus className="h-4 w-4" />
              Log Return / RTO
            </Link>
          </Button>
        </div>
      </div>

      {retList.length === 0 ? (
        <EmptyState
          icon={<RotateCcw className="h-6 w-6" />}
          title="No returns or RTOs logged"
          description="When a customer return or RTO happens, log it against the original order so revenue and inventory stay accurate."
          actionLabel="Log Return / RTO"
          actionHref="/returns/new"
        />
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {retList.map((r) => {
              const ord = orderMap.get(r.order_id);
              const items = itemList.filter((i) => i.return_id === r.id);
              const totalRefund = items.reduce((s, i) => s + Number(i.refund_amount || 0), 0);
              const totalFees =
                Number(r.return_shipping_fee || 0) +
                Number(r.other_marketplace_charges || 0) +
                Number(r.marketplace_fee_gst || 0);
              return (
                <Card key={r.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/returns/${r.id}`}
                        className="font-mono text-sm font-semibold text-blue-600 hover:underline block truncate"
                      >
                        {r.return_number}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {ord?.marketplace_order_id || '—'} · {formatDateIN(r.return_date)}
                      </p>
                    </div>
                    <Badge variant={r.inspection_status === 'inspected' ? 'profit' : 'pending'}>
                      {r.inspection_status}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={r.return_type === 'rto' ? 'pending' : 'loss'}>
                      {RETURN_TYPE_LABELS[r.return_type] || r.return_type}
                    </Badge>
                    <span className="text-xs font-mono text-slate-600">
                      {items.map((i) => `${i.sku}×${i.return_quantity}`).join(', ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-slate-100 pt-2">
                    <span>Refund: <strong>{formatINR(totalRefund)}</strong></span>
                    <span>Fees: <strong className="text-red-600">{formatINR(totalFees)}</strong></span>
                  </div>
                  <div className="flex gap-2">
                    <Button asChild variant="outline" size="sm" className="flex-1">
                      <Link href={`/returns/${r.id}`}>
                        {r.inspection_status === 'inspected' ? 'View Return' : 'Inspect Item'}
                      </Link>
                    </Button>
                    <DeleteReturnButton
                      returnId={r.id}
                      returnNumber={r.return_number}
                      variant="outline"
                    />
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Return # / Date</TableHead>
                <TableHead>Order / Marketplace</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>SKUs & Condition</TableHead>
                <TableHead className="text-right">Refund</TableHead>
                <TableHead className="text-right">Return Fees</TableHead>
                <TableHead>Inspection</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {retList.map((r) => {
                const ord = orderMap.get(r.order_id);
                const items = itemList.filter((i) => i.return_id === r.id);
                const totalRefund = items.reduce((s, i) => s + Number(i.refund_amount || 0), 0);
                const totalFees =
                  Number(r.return_shipping_fee || 0) +
                  Number(r.other_marketplace_charges || 0) +
                  Number(r.marketplace_fee_gst || 0);

                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link
                        href={`/returns/${r.id}`}
                        className="font-mono text-xs font-semibold text-blue-600 hover:underline"
                      >
                        {r.return_number}
                      </Link>
                      <p className="text-xs text-slate-500">{formatDateIN(r.return_date)}</p>
                    </TableCell>
                    <TableCell>
                      <p className="font-mono text-xs font-medium">
                        {ord?.marketplace_order_id || '—'}
                      </p>
                      <p className="text-xs text-slate-500">{ord?.marketplace_name || ''}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.return_type === 'rto' ? 'pending' : 'loss'}>
                        {RETURN_TYPE_LABELS[r.return_type] || r.return_type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {items.map((it) => (
                        <div key={it.id} className="flex items-center gap-1.5">
                          <span className="font-mono">
                            {it.sku} × {it.return_quantity}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">
                            {CONDITION_LABELS[it.product_condition] || it.product_condition}
                          </span>
                        </div>
                      ))}
                    </TableCell>
                    <TableCell className="text-right">{formatINR(totalRefund)}</TableCell>
                    <TableCell className="text-right text-red-600">{formatINR(totalFees)}</TableCell>
                    <TableCell>
                      <Badge variant={r.inspection_status === 'inspected' ? 'profit' : 'pending'}>
                        {r.inspection_status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/returns/${r.id}`}>
                          {r.inspection_status === 'inspected' ? 'View' : 'Inspect'}
                        </Link>
                      </Button>
                      <DeleteReturnButton returnId={r.id} returnNumber={r.return_number} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
        </>
      )}
    </div>
  );
}

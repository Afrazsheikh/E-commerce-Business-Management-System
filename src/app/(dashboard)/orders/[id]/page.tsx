import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean, findOneClean } from '@/lib/mongodb/client';
import { ORDER_STATUS_LABELS, RETURN_TYPE_LABELS } from '@/lib/accounting/constants';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { OrderDetailActions } from '@/components/orders/order-detail-actions';
import { TrackAwbButton } from '@/components/orders/delhivery-tracker';
import { LiveParcelTimelineCard } from '@/components/orders/parcel-tracking-inline';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { BusinessProfile, Order, OrderItem, ReturnRecord } from '@/types/database';

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [ord, orderItems, returns, profile] = await Promise.all([
    findOneClean<Order>(db, 'orders', { id, owner_id: user.id }),
    findAllClean<OrderItem>(db, 'order_items', { order_id: id, owner_id: user.id }),
    findAllClean<ReturnRecord>(db, 'returns', { order_id: id, owner_id: user.id }),
    findOneClean<BusinessProfile>(db, 'profiles', { id: user.id }),
  ]);

  if (!ord) notFound();

  const hasTrackingApi = Boolean(
    profile?.ship24_api_key?.trim() ||
      profile?.delhivery_api_token?.trim() ||
      process.env.SHIP24_API_KEY?.trim() ||
      process.env.DELHIVERY_API_TOKEN?.trim()
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Link
            href="/orders"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Orders
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Order {ord.marketplace_order_id}
            </h1>
            <Badge variant="sales">{ord.marketplace_name}</Badge>
            <Badge variant="outline">
              {ORDER_STATUS_LABELS[ord.order_status] || ord.order_status}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Internal Ref: {ord.internal_order_number} · Date: {formatDateIN(ord.order_date)} ·{' '}
            {ord.is_interstate ? 'Inter-state (IGST)' : 'Intra-state (CGST+SGST)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <OrderDetailActions orderId={ord.id} currentStatus={ord.order_status} />
          <Button asChild variant="outline" size="sm">
            <Link href={`/returns/new?orderId=${ord.id}`}>
              <RotateCcw className="h-3.5 w-3.5" />
              Log Return / RTO
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Customer, Shipping Location & Courier Details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-400">Customer</p>
            <p className="font-medium text-slate-900 mt-0.5">{ord.customer_name || '—'}</p>
            {ord.payment_mode && ord.payment_mode !== 'UNKNOWN' && (
              <Badge variant="outline" className="mt-1 text-[11px]">{ord.payment_mode}</Badge>
            )}
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs font-semibold uppercase text-slate-400">Delivery Location</p>
            <p className="text-slate-700 mt-0.5">
              {ord.shipping_address ||
                [ord.shipping_city, ord.shipping_state, ord.shipping_pincode]
                  .filter(Boolean)
                  .join(', ') ||
                '—'}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-slate-400">Courier / AWB / Invoice</p>
            <p className="font-medium text-slate-900 mt-0.5">{ord.courier || '—'}</p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <p className="font-mono text-xs text-slate-500">
                {ord.awb || ord.customer_reference || 'No AWB'}
                {ord.invoice_number ? ` · Inv: ${ord.invoice_number}` : ''}
              </p>
              {(ord.awb || ord.customer_reference) && (
                <TrackAwbButton
                  awb={ord.awb || ord.customer_reference || ''}
                  courier={ord.courier}
                />
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <LiveParcelTimelineCard order={ord} hasTrackingApi={hasTrackingApi} />

      <Card>
        <CardHeader>
          <CardTitle>Order Items, Cost Snapshots & Fee Ledger</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU / Product</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Taxable</TableHead>
                <TableHead className="text-right">Output GST</TableHead>
                <TableHead className="text-right">Unit Cost Snap.</TableHead>
                <TableHead className="text-right">MP Fees + GST</TableHead>
                <TableHead className="text-right">Est. Settlement</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orderItems.map((it) => {
                const fees =
                  Number(it.commission) +
                  Number(it.forward_shipping_fee) +
                  Number(it.closing_fee) +
                  Number(it.collection_fee) +
                  Number(it.other_marketplace_fees) +
                  Number(it.gst_on_marketplace_fees);
                return (
                  <TableRow key={it.id}>
                    <TableCell>
                      <p className="font-semibold text-slate-900">{it.product_name}</p>
                      <span className="font-mono text-xs text-slate-500">{it.sku}</span>
                    </TableCell>
                    <TableCell className="text-right">{it.quantity}</TableCell>
                    <TableCell className="text-right">{formatINR(it.taxable_value)}</TableCell>
                    <TableCell className="text-right text-xs">
                      {formatINR(it.gst_amount)} ({it.gst_rate}%)
                    </TableCell>
                    <TableCell className="text-right">{formatINR(it.product_cost_snapshot)}</TableCell>
                    <TableCell className="text-right text-red-600">{formatINR(fees)}</TableCell>
                    <TableCell className="text-right font-semibold text-blue-600">
                      {formatINR(it.settlement_amount)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {returns.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Linked Returns & RTO</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {returns.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm"
                >
                  <div>
                    <Link
                      href={`/returns/${r.id}`}
                      className="font-mono font-semibold text-blue-600 hover:underline"
                    >
                      {r.return_number}
                    </Link>
                    <span className="ml-2 text-slate-600">
                      {RETURN_TYPE_LABELS[r.return_type] || r.return_type}
                    </span>
                  </div>
                  <Badge variant={r.inspection_status === 'inspected' ? 'profit' : 'pending'}>
                    {r.inspection_status}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

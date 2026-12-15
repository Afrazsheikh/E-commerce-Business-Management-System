'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Search, ShoppingCart, Download, Eye, Trash2 } from 'lucide-react';
import { ORDER_STATUS_LABELS } from '@/lib/accounting/constants';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { deleteOrderAction } from '@/lib/actions/delete';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { Marketplace, Order, OrderItem } from '@/types/database';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';

interface OrdersClientProps {
  orders: Order[];
  orderItems: OrderItem[];
  marketplaces: Marketplace[];
}

function getStatusVariant(status: string) {
  if (status === 'delivered') return 'profit';
  if (status === 'cancelled' || status === 'customer_returned') return 'loss';
  if (status === 'rto' || status === 'shipped' || status === 'packed') return 'pending';
  return 'sales';
}

export function OrdersClient({ orders, orderItems, marketplaces }: OrdersClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [mpFilter, setMpFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [deleting, setDeleting] = useState(false);

  const itemsByOrder = useMemo(() => {
    const map = new Map<string, OrderItem[]>();
    for (const oi of orderItems) {
      const list = map.get(oi.order_id) || [];
      list.push(oi);
      map.set(oi.order_id, list);
    }
    return map;
  }, [orderItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (mpFilter !== 'all' && o.marketplace_id !== mpFilter) return false;
      if (statusFilter !== 'all' && o.order_status !== statusFilter) return false;
      if (q) {
        const items = itemsByOrder.get(o.id) || [];
        const skuMatch = items.some(
          (i) => i.sku.toLowerCase().includes(q) || i.product_name.toLowerCase().includes(q)
        );
        return (
          o.marketplace_order_id.toLowerCase().includes(q) ||
          o.internal_order_number.toLowerCase().includes(q) ||
          (o.customer_name || '').toLowerCase().includes(q) ||
          skuMatch
        );
      }
      return true;
    });
  }, [orders, mpFilter, statusFilter, search, itemsByOrder]);

  async function handleDeleteOrder() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteOrderAction(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);

    if (res.error) toast.error(res.error);
    else {
      toast.success(`Deleted order ${deleteTarget.marketplace_order_id}`);
      router.refresh();
    }
  }

  const exportRows = filtered.map((o) => {
    const items = itemsByOrder.get(o.id) || [];
    const gross = items.reduce(
      (s, i) => s + Number(i.selling_price) * Number(i.quantity) - Number(i.discount),
      0
    );
    const fees = items.reduce(
      (s, i) =>
        s +
        Number(i.commission) +
        Number(i.forward_shipping_fee) +
        Number(i.closing_fee) +
        Number(i.collection_fee) +
        Number(i.other_marketplace_fees) +
        Number(i.gst_on_marketplace_fees),
      0
    );
    return {
      internal_order_number: o.internal_order_number,
      marketplace_name: o.marketplace_name,
      marketplace_order_id: o.marketplace_order_id,
      order_date: o.order_date,
      skus: items.map((i) => `${i.sku}×${i.quantity}`).join(', '),
      gross_sale: gross,
      marketplace_fees: fees,
      status: ORDER_STATUS_LABELS[o.order_status] || o.order_status,
      settlement_status: o.settlement_status,
    };
  });

  const exportCols = [
    { header: 'Order #', key: 'internal_order_number' as const, width: 18 },
    { header: 'Marketplace', key: 'marketplace_name' as const, width: 14 },
    { header: 'Marketplace Order ID', key: 'marketplace_order_id' as const, width: 22 },
    { header: 'Date', key: 'order_date' as const, width: 14 },
    { header: 'SKUs', key: 'skus' as const, width: 28 },
    { header: 'Gross Sale (INR)', key: 'gross_sale' as const, width: 16 },
    { header: 'MP Fees (INR)', key: 'marketplace_fees' as const, width: 16 },
    { header: 'Status', key: 'status' as const, width: 16 },
    { header: 'Settlement', key: 'settlement_status' as const, width: 14 },
  ];

  if (orders.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingCart className="h-6 w-6" />}
        title="No orders entered yet"
        description="Record your first manual order from Meesho, Flipkart, or Amazon to track stock and net profit."
        actionLabel="Create First Order"
        actionHref="/orders/new"
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="flex flex-1 flex-col sm:flex-row gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search Order ID, SKU, or Customer..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select value={mpFilter} onValueChange={setMpFilter}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Marketplace" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Marketplaces</SelectItem>
                {marketplaces.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {Object.entries(ORDER_STATUS_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToCsv('orders-report', exportRows, exportCols)}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToExcel('orders-report', 'Orders', exportRows, exportCols)}
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {filtered.map((ord) => {
          const items = itemsByOrder.get(ord.id) || [];
          const gross = items.reduce(
            (s, i) => s + Number(i.selling_price) * Number(i.quantity) - Number(i.discount),
            0
          );
          const fees = items.reduce(
            (s, i) =>
              s +
              Number(i.commission) +
              Number(i.forward_shipping_fee) +
              Number(i.closing_fee) +
              Number(i.collection_fee) +
              Number(i.other_marketplace_fees) +
              Number(i.gst_on_marketplace_fees),
            0
          );
          return (
            <Card key={ord.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    href={`/orders/${ord.id}`}
                    className="font-mono text-sm font-semibold text-blue-600 hover:underline block truncate"
                  >
                    {ord.marketplace_order_id}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {ord.marketplace_name} · {formatDateIN(ord.order_date)}
                  </p>
                </div>
                <Badge variant={getStatusVariant(ord.order_status)}>
                  {ORDER_STATUS_LABELS[ord.order_status] || ord.order_status}
                </Badge>
              </div>
              {ord.live_tracking_status && (
                <p className="text-[11px] font-medium text-indigo-700 bg-indigo-50 rounded px-2 py-1">
                  {ord.live_tracking_status}
                  {ord.live_tracking_location ? ` · ${ord.live_tracking_location}` : ''}
                </p>
              )}
              <div className="text-xs font-mono text-slate-600">
                {items.map((i) => `${i.sku} × ${i.quantity}`).join(', ')}
              </div>
              <div className="flex items-center justify-between text-xs border-t border-slate-100 pt-2">
                <span>
                  Sale: <strong className="text-blue-600">{formatINR(gross)}</strong>
                </span>
                <span>
                  Fees: <strong className="text-red-600">{formatINR(fees)}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Button asChild variant="outline" size="sm" className="flex-1">
                  <Link href={`/orders/${ord.id}`}>View / Update Status</Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteTarget(ord)}
                  title="Delete Order"
                >
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order # / MP Ref</TableHead>
              <TableHead>Marketplace</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>SKUs</TableHead>
              <TableHead className="text-right">Gross Sale</TableHead>
              <TableHead className="text-right">COGS Snap.</TableHead>
              <TableHead className="text-right">MP Fees</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((ord) => {
              const items = itemsByOrder.get(ord.id) || [];
              const gross = items.reduce(
                (s, i) => s + Number(i.selling_price) * Number(i.quantity) - Number(i.discount),
                0
              );
              const cogs = items.reduce(
                (s, i) => s + Number(i.product_cost_snapshot) * Number(i.quantity),
                0
              );
              const fees = items.reduce(
                (s, i) =>
                  s +
                  Number(i.commission) +
                  Number(i.forward_shipping_fee) +
                  Number(i.closing_fee) +
                  Number(i.collection_fee) +
                  Number(i.other_marketplace_fees) +
                  Number(i.gst_on_marketplace_fees),
                0
              );

              return (
                <TableRow key={ord.id}>
                  <TableCell>
                    <Link
                      href={`/orders/${ord.id}`}
                      className="font-mono text-xs font-semibold text-blue-600 hover:underline"
                    >
                      {ord.marketplace_order_id}
                    </Link>
                    <p className="text-[11px] text-slate-500">{ord.internal_order_number}</p>
                  </TableCell>
                  <TableCell className="font-medium">{ord.marketplace_name}</TableCell>
                  <TableCell className="text-xs whitespace-nowrap">
                    {formatDateIN(ord.order_date)}
                  </TableCell>
                  <TableCell className="text-xs">
                    {items.map((i) => (
                      <div key={i.id} className="font-mono">
                        {i.sku} × {i.quantity}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className="text-right font-semibold text-blue-600">
                    {formatINR(gross)}
                  </TableCell>
                  <TableCell className="text-right text-xs">{formatINR(cogs)}</TableCell>
                  <TableCell className="text-right text-xs text-slate-600">
                    {formatINR(fees)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusVariant(ord.order_status)}>
                      {ORDER_STATUS_LABELS[ord.order_status] || ord.order_status}
                    </Badge>
                    {ord.live_tracking_status && (
                      <p className="text-[11px] text-indigo-700 mt-0.5 max-w-[160px] truncate">
                        {ord.live_tracking_status}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/orders/${ord.id}`}>
                        <Eye className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(ord)}
                      title="Delete Order"
                    >
                      <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Order?"
        description={`Delete order ${deleteTarget?.marketplace_order_id}? This will also reverse any stock movements and linked returns for this order.`}
        confirmLabel="Delete Order"
        loading={deleting}
        onConfirm={handleDeleteOrder}
      />
    </div>
  );
}

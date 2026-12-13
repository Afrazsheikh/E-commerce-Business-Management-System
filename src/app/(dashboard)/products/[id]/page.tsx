import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean, findOneClean } from '@/lib/mongodb/client';
import { getInventoryStockSummaries } from '@/lib/mongodb/bootstrap';
import { calculateProfitAndLoss } from '@/lib/accounting/engine';
import { formatINR, formatPercent, formatDateIN } from '@/lib/accounting/format';
import { KpiCard } from '@/components/shared/kpi-card';
import { ProductForm } from '@/components/products/product-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import type {
  InventoryMovement,
  Order,
  OrderItem,
  Product,
  ReturnClaim,
  ReturnItem,
  ReturnRecord,
  StockPurchase,
  StockPurchaseItem,
} from '@/types/database';

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [
    prod,
    summaries,
    movements,
    purchaseItems,
    receivedPurchases,
    orderItems,
    orders,
    returns,
    returnItems,
    claims,
  ] = await Promise.all([
    findOneClean<Product>(db, 'products', { id, owner_id: user.id }),
    getInventoryStockSummaries(db, user.id, [id]),
    findAllClean<InventoryMovement>(
      db,
      'inventory_movements',
      { product_id: id, owner_id: user.id },
      { movement_date: -1 },
      50
    ),
    findAllClean<StockPurchaseItem>(db, 'stock_purchase_items', {
      product_id: id,
      owner_id: user.id,
    }),
    findAllClean<StockPurchase>(db, 'stock_purchases', {
      owner_id: user.id,
      receipt_status: 'received',
    }),
    findAllClean<OrderItem>(db, 'order_items', { product_id: id, owner_id: user.id }),
    findAllClean<Order>(db, 'orders', { owner_id: user.id }),
    findAllClean<ReturnRecord>(db, 'returns', { owner_id: user.id }),
    findAllClean<ReturnItem>(db, 'return_items', { product_id: id, owner_id: user.id }),
    findAllClean<ReturnClaim>(db, 'return_claims', { owner_id: user.id }),
  ]);

  if (!prod) notFound();

  const stock = summaries[0] ?? null;
  const receivedPurchaseIds = new Set(receivedPurchases.map((p) => p.id));
  const totalPurchased = purchaseItems.reduce(
    (acc, pi) => (receivedPurchaseIds.has(pi.purchase_id) ? acc + Number(pi.quantity || 0) : acc),
    0
  );

  const pnl = calculateProfitAndLoss({
    products: [prod],
    orders,
    orderItems,
    returns,
    returnItems,
    claims,
    expenses: [],
  });

  const pStats = pnl.productBreakdown[0];
  const unitsSold = pStats?.unitsSold ?? 0;
  const unitsReturned = pStats?.unitsReturned ?? 0;
  const returnPct = unitsSold > 0 ? (unitsReturned / unitsSold) * 100 : 0;
  const totalMpFees =
    (pStats?.commission ?? 0) +
    (pStats?.forwardShipping ?? 0) +
    (pStats?.closingAndCollectionFees ?? 0) +
    (pStats?.otherMarketplaceFees ?? 0) +
    (pStats?.nonRecoverableFeeGst ?? 0);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Products
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{prod.product_name}</h1>
          <Badge variant="outline" className="font-mono">{prod.sku}</Badge>
          {prod.variant_label && <Badge variant="secondary">{prod.variant_label}</Badge>}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <KpiCard title="Units Purchased" value={String(totalPurchased)} />
        <KpiCard title="Units Sold" value={String(unitsSold)} tone="sales" />
        <KpiCard title="Returned Units" value={String(unitsReturned)} tone="pending" />
        <KpiCard title="Damaged Units" value={String(stock?.damaged_qty ?? 0)} tone="loss" />
        <KpiCard title="Sellable Stock" value={String(stock?.sellable_qty ?? 0)} tone="profit" />
        <KpiCard title="Return %" value={formatPercent(returnPct)} tone="pending" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard title="Net Revenue" value={formatINR(pStats?.netSalesExclGst ?? 0)} tone="sales" />
        <KpiCard title="Total COGS" value={formatINR(pStats?.netCogs ?? 0)} />
        <KpiCard title="Marketplace Fees" value={formatINR(totalMpFees)} />
        <KpiCard
          title="Total Profit"
          value={formatINR(pStats?.contributionProfit ?? 0)}
          tone={(pStats?.contributionProfit ?? 0) >= 0 ? 'profit' : 'loss'}
        />
        <KpiCard
          title="Profit Margin"
          value={formatPercent(pStats?.profitMarginPct ?? 0)}
          tone={(pStats?.profitMarginPct ?? 0) >= 0 ? 'profit' : 'loss'}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ProductForm mode="edit" initial={prod} />

        <Card>
          <CardHeader>
            <CardTitle>Recent Inventory Movements</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Bucket</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-nowrap text-xs">
                      {formatDateIN(m.movement_date)}
                    </TableCell>
                    <TableCell className="text-xs font-medium">{m.movement_type}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[11px]">
                        {m.bucket}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold ${
                        m.quantity_delta > 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                    </TableCell>
                    <TableCell className="text-xs text-slate-500 max-w-[180px] truncate">
                      {m.reason || m.reference_code || '—'}
                    </TableCell>
                  </TableRow>
                ))}
                {movements.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-6 text-slate-500">
                      No inventory movements yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

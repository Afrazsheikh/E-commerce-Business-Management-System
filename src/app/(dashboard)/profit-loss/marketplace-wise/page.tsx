import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { loadBusinessDataset } from '@/lib/data/business-data';
import { calculateProfitAndLoss } from '@/lib/accounting/engine';
import { formatINR, formatPercent } from '@/lib/accounting/format';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export default async function MarketplaceWiseProfitLossPage() {
  const dataset = await loadBusinessDataset();
  if (!dataset) redirect('/login');

  const pnl = calculateProfitAndLoss({
    products: dataset.products,
    orders: dataset.orders,
    orderItems: dataset.orderItems,
    returns: dataset.returns,
    returnItems: dataset.returnItems,
    claims: dataset.claims,
    expenses: dataset.expenses,
    settlements: dataset.settlements,
  });

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/profit-loss"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Profit & Loss
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Marketplace-wise Profit & Loss
        </h1>
        <p className="text-sm text-slate-500">
          Compare true net profit across Meesho, Flipkart & Amazon after fees, returns, RTOs, and marketplace-specific ads.
        </p>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Marketplace</TableHead>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="text-right">Delivered</TableHead>
              <TableHead className="text-right">Returns / RTO</TableHead>
              <TableHead className="text-right">Net Sales</TableHead>
              <TableHead className="text-right">Net COGS</TableHead>
              <TableHead className="text-right">MP Fees + GST</TableHead>
              <TableHead className="text-right">Return/RTO + Loss</TableHead>
              <TableHead className="text-right">Net Profit</TableHead>
              <TableHead className="text-right">Margin</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pnl.marketplaceBreakdown.map((m) => (
              <TableRow key={m.marketplaceId}>
                <TableCell className="font-semibold text-slate-900">{m.marketplaceName}</TableCell>
                <TableCell className="text-right">{m.totalOrders}</TableCell>
                <TableCell className="text-right text-emerald-600">{m.deliveredOrders}</TableCell>
                <TableCell className="text-right text-amber-600">
                  {m.returnedOrders} / {m.rtoOrders}
                </TableCell>
                <TableCell className="text-right font-medium text-blue-600">
                  {formatINR(m.netSalesExclGst)}
                </TableCell>
                <TableCell className="text-right">{formatINR(m.netCogs)}</TableCell>
                <TableCell className="text-right text-red-600">
                  {formatINR(m.marketplaceFees + m.nonRecoverableFeeGst)}
                </TableCell>
                <TableCell className="text-right text-red-600">
                  {formatINR(
                    m.returnAndRtoExpenses +
                      m.marketplaceDirectExpenses +
                      m.inventoryWriteOffs -
                      m.claimRecoveries
                  )}
                </TableCell>
                <TableCell
                  className={`text-right font-bold ${
                    m.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {formatINR(m.netProfit)}
                </TableCell>
                <TableCell className="text-right text-xs">
                  {formatPercent(m.profitMarginPct)}
                </TableCell>
              </TableRow>
            ))}
            {pnl.marketplaceBreakdown.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="text-center py-8 text-slate-500">
                  No marketplace order data yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

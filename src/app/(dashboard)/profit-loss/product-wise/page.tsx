import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { loadBusinessDataset } from '@/lib/data/business-data';
import { calculateProfitAndLoss } from '@/lib/accounting/engine';
import { formatINR, formatPercent } from '@/lib/accounting/format';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export default async function ProductWiseProfitLossPage() {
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
          Product / SKU-wise Profit & Loss
        </h1>
        <p className="text-sm text-slate-500">
          All-time SKU contribution profit after return reversals, COGS snapshots, marketplace fees, and write-offs.
        </p>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU / Product</TableHead>
              <TableHead className="text-right">Sold</TableHead>
              <TableHead className="text-right">Returned</TableHead>
              <TableHead className="text-right">Net Sales</TableHead>
              <TableHead className="text-right">Net COGS</TableHead>
              <TableHead className="text-right">MP Fees</TableHead>
              <TableHead className="text-right">Return/Loss</TableHead>
              <TableHead className="text-right">Contribution Profit</TableHead>
              <TableHead className="text-right">Margin</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pnl.productBreakdown.map((p) => {
              const fees =
                p.commission +
                p.forwardShipping +
                p.closingAndCollectionFees +
                p.otherMarketplaceFees +
                p.nonRecoverableFeeGst +
                p.directCosts;
              const retLoss = p.returnCharges + p.inventoryWriteOffs - p.claimRecoveries;

              return (
                <TableRow key={p.productId}>
                  <TableCell>
                    <Link
                      href={`/products/${p.productId}`}
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      {p.productName}
                    </Link>
                    <span className="block font-mono text-xs text-slate-500">{p.sku}</span>
                  </TableCell>
                  <TableCell className="text-right">{p.unitsSold}</TableCell>
                  <TableCell className="text-right text-amber-600">{p.unitsReturned}</TableCell>
                  <TableCell className="text-right font-medium text-blue-600">
                    {formatINR(p.netSalesExclGst)}
                  </TableCell>
                  <TableCell className="text-right">{formatINR(p.netCogs)}</TableCell>
                  <TableCell className="text-right text-red-600">{formatINR(fees)}</TableCell>
                  <TableCell className="text-right text-red-600">{formatINR(retLoss)}</TableCell>
                  <TableCell
                    className={`text-right font-bold ${
                      p.contributionProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {formatINR(p.contributionProfit)}
                  </TableCell>
                  <TableCell className="text-right text-xs">
                    {formatPercent(p.profitMarginPct)}
                  </TableCell>
                </TableRow>
              );
            })}
            {pnl.productBreakdown.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-8 text-slate-500">
                  No delivered product sales recorded yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

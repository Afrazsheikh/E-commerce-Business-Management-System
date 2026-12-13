'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { format, subMonths } from 'date-fns';
import { Download, Printer, ArrowRight } from 'lucide-react';
import { calculateProfitAndLoss } from '@/lib/accounting/engine';
import { filterDatasetByRange } from '@/lib/accounting/date-filters';
import { formatINR, formatPercent } from '@/lib/accounting/format';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { FullBusinessDataset } from '@/lib/data/business-data';
import { KpiCard } from '@/components/shared/kpi-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export function ProfitLossClient({ dataset }: { dataset: FullBusinessDataset }) {
  const [periodMode, setPeriodMode] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [selectedYear, setSelectedYear] = useState(format(new Date(), 'yyyy'));
  const [mpFilter, setMpFilter] = useState('all');

  const { curStart, curEnd, prevStart, prevEnd, prevLabel } = useMemo(() => {
    if (periodMode === 'monthly') {
      const [y, m] = selectedMonth.split('-').map(Number);
      const curDate = new Date(y, (m || 1) - 1, 1);
      const prevDate = subMonths(curDate, 1);
      const curYm = format(curDate, 'yyyy-MM');
      const prevYm = format(prevDate, 'yyyy-MM');
      return {
        curStart: `${curYm}-01`,
        curEnd: `${curYm}-31`,
        prevStart: `${prevYm}-01`,
        prevEnd: `${prevYm}-31`,
        prevLabel: prevYm,
      };
    } else {
      const prevY = String(Number(selectedYear) - 1);
      return {
        curStart: `${selectedYear}-01-01`,
        curEnd: `${selectedYear}-12-31`,
        prevStart: `${prevY}-01-01`,
        prevEnd: `${prevY}-12-31`,
        prevLabel: prevY,
      };
    }
  }, [periodMode, selectedMonth, selectedYear]);

  const curPnl = useMemo(
    () => calculateProfitAndLoss(filterDatasetByRange(dataset, curStart, curEnd, mpFilter)),
    [dataset, curStart, curEnd, mpFilter]
  );

  const prevPnl = useMemo(
    () => calculateProfitAndLoss(filterDatasetByRange(dataset, prevStart, prevEnd, mpFilter)),
    [dataset, prevStart, prevEnd, mpFilter]
  );

  const rows = [
    { label: 'Gross Delivered Sales (Excl. Output GST)', cur: curPnl.grossSalesExclGst, prev: prevPnl.grossSalesExclGst, bold: false },
    { label: 'Less: Valid Customer Return Reversals', cur: -curPnl.salesReversalsExclGst, prev: -prevPnl.salesReversalsExclGst, bold: false },
    { label: 'Net Sales (Excl. GST)', cur: curPnl.netSalesExclGst, prev: prevPnl.netSalesExclGst, bold: true },
    { label: 'Less: Net Cost of Goods Sold (COGS)', cur: -curPnl.netCogs, prev: -prevPnl.netCogs, bold: false },
    { label: 'Gross Profit', cur: curPnl.grossProfit, prev: prevPnl.grossProfit, bold: true },
    { label: 'Less: Marketplace Commissions', cur: -curPnl.marketplaceCommissions, prev: -prevPnl.marketplaceCommissions, bold: false },
    { label: 'Less: Forward Shipping Fees', cur: -curPnl.forwardShippingFees, prev: -prevPnl.forwardShippingFees, bold: false },
    { label: 'Less: Closing & Collection Fees', cur: -curPnl.closingAndCollectionFees, prev: -prevPnl.closingAndCollectionFees, bold: false },
    { label: 'Less: Other Marketplace & Direct Fees', cur: -(curPnl.otherMarketplaceFees + curPnl.otherDirectOrderCosts), prev: -(prevPnl.otherMarketplaceFees + prevPnl.otherDirectOrderCosts), bold: false },
    { label: 'Less: Non-Recoverable GST on Fees', cur: -curPnl.nonRecoverableFeeGst, prev: -prevPnl.nonRecoverableFeeGst, bold: false },
    { label: 'Less: Return & RTO Charges', cur: -curPnl.returnAndRtoExpenses, prev: -prevPnl.returnAndRtoExpenses, bold: false },
    { label: 'Less: Advertising Expenses', cur: -curPnl.advertisingExpenses, prev: -prevPnl.advertisingExpenses, bold: false },
    { label: 'Less: Packaging Expenses', cur: -curPnl.packagingExpenses, prev: -prevPnl.packagingExpenses, bold: false },
    { label: 'Less: Labour & Warehouse Rent', cur: -(curPnl.labourExpenses + curPnl.warehouseExpenses), prev: -(prevPnl.labourExpenses + prevPnl.warehouseExpenses), bold: false },
    { label: 'Less: Other Operating Expenses', cur: -curPnl.otherOperatingExpenses, prev: -prevPnl.otherOperatingExpenses, bold: false },
    { label: 'Less: Confirmed Inventory Write-offs', cur: -curPnl.confirmedInventoryWriteOffs, prev: -prevPnl.confirmedInventoryWriteOffs, bold: false },
    { label: 'Add: Actual Claim Recoveries Received', cur: curPnl.actualClaimRecoveries, prev: prevPnl.actualClaimRecoveries, bold: false },
    { label: 'Operating Net Profit / (Loss)', cur: curPnl.operatingNetProfit, prev: prevPnl.operatingNetProfit, bold: true },
  ];

  const exportCols = [
    { header: 'Particulars', key: 'label' as const, width: 42 },
    { header: periodMode === 'monthly' ? selectedMonth : selectedYear, key: 'cur' as const, width: 18 },
    { header: `Prev (${prevLabel})`, key: 'prev' as const, width: 18 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Profit & Loss Statement
          </h1>
          <p className="text-sm text-slate-500">
            Accrual-based net profit engine with GST separation, return reversals, and zero double-counting.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 no-print w-full lg:w-auto">
          <Select value={periodMode} onValueChange={(v) => setPeriodMode(v as 'monthly' | 'yearly')}>
            <SelectTrigger className="w-full sm:w-32 bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="yearly">Yearly</SelectItem>
            </SelectContent>
          </Select>

          {periodMode === 'monthly' ? (
            <Input
              type="month"
              className="w-full sm:w-40 bg-white"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
            />
          ) : (
            <Input
              type="number"
              min="2020"
              max="2035"
              className="w-full sm:w-28 bg-white"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
            />
          )}

          <Select value={mpFilter} onValueChange={setMpFilter}>
            <SelectTrigger className="col-span-2 w-full sm:w-44 bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Marketplaces</SelectItem>
              {dataset.marketplaces.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => exportToCsv('profit-loss-statement', rows, exportCols)}
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportToExcel('profit-loss-statement', 'Profit & Loss', rows, exportCols)}
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      {/* Sub-navigation Links */}
      <div className="flex flex-wrap gap-3 no-print">
        <Button asChild variant="outline" size="sm">
          <Link href="/profit-loss/product-wise">
            Product-wise P&L <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/profit-loss/marketplace-wise">
            Marketplace-wise P&L <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Net Sales (Excl. GST)" value={formatINR(curPnl.netSalesExclGst)} tone="sales" />
        <KpiCard
          title="Gross Profit"
          value={formatINR(curPnl.grossProfit)}
          tone={curPnl.grossProfit >= 0 ? 'profit' : 'loss'}
        />
        <KpiCard
          title="Net Operating Profit"
          value={formatINR(curPnl.operatingNetProfit)}
          subtitle={`Margin: ${formatPercent(curPnl.profitMarginPct)}`}
          tone={curPnl.operatingNetProfit >= 0 ? 'profit' : 'loss'}
        />
        <KpiCard
          title="Pending Claims (Excluded)"
          value={formatINR(curPnl.pendingClaimAmount)}
          subtitle="Not counted until recovered"
          tone="pending"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Income Statement ({periodMode === 'monthly' ? selectedMonth : selectedYear} vs {prevLabel})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Particulars</TableHead>
                <TableHead className="text-right">
                  {periodMode === 'monthly' ? selectedMonth : selectedYear}
                </TableHead>
                <TableHead className="text-right">Previous ({prevLabel})</TableHead>
                <TableHead className="text-right">Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const delta = r.cur - r.prev;
                return (
                  <TableRow key={r.label} className={r.bold ? 'bg-slate-50/90 font-semibold' : ''}>
                    <TableCell className={r.bold ? 'text-slate-900' : 'text-slate-700'}>
                      {r.label}
                    </TableCell>
                    <TableCell
                      className={`text-right ${
                        r.bold
                          ? r.cur >= 0
                            ? 'text-emerald-700'
                            : 'text-red-600'
                          : r.cur < 0
                            ? 'text-red-600'
                            : 'text-slate-800'
                      }`}
                    >
                      {formatINR(r.cur)}
                    </TableCell>
                    <TableCell className="text-right text-slate-500">{formatINR(r.prev)}</TableCell>
                    <TableCell
                      className={`text-right text-xs ${
                        delta >= 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {delta >= 0 ? `+${formatINR(delta)}` : formatINR(delta)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Separate Cash Settlement & GST Summaries */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Cash Settlement Reconciliation (Separate from P&L)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Expected Settlement Payout</span>
              <span className="font-semibold">{formatINR(curPnl.settlementExpectedPayout)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Actual Bank Received</span>
              <span className="font-semibold text-emerald-600">
                {formatINR(curPnl.settlementActualBankReceived)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">TDS + TCS Withheld</span>
              <span className="font-medium text-amber-600">{formatINR(curPnl.settlementTdsTcs)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2">
              <span className="font-medium">Reconciliation Variance</span>
              <span className="font-bold">{formatINR(curPnl.settlementDifference)}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">GST Summary (Output vs Recoverable Input)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Net Output GST Collected</span>
              <span className="font-semibold">{formatINR(curPnl.netOutputGst)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Input GST ITC (Expenses)</span>
              <span className="font-semibold text-emerald-600">
                {formatINR(curPnl.inputGstFromExpenses)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Eligible Marketplace Fee GST ITC</span>
              <span className="font-semibold text-emerald-600">
                {formatINR(curPnl.recoverableFeeGstItc)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2">
              <span className="font-medium">Non-Recoverable Fee GST (Expensed)</span>
              <span className="font-semibold text-red-600">
                {formatINR(curPnl.nonRecoverableFeeGst)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

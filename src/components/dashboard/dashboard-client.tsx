'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  IndianRupee,
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  Wallet,
  FileUp,
  ArrowRight,
  AlertTriangle,
  BellRing,
} from 'lucide-react';
import { calculateProfitAndLoss } from '@/lib/accounting/engine';
import {
  filterDatasetByRange,
  resolveDatePresetRange,
  type DatePreset,
} from '@/lib/accounting/date-filters';
import { formatDateIN, formatINR, formatPercent } from '@/lib/accounting/format';
import { ORDER_STATUS_LABELS } from '@/lib/accounting/constants';
import type { FullBusinessDataset } from '@/lib/data/business-data';
import { KpiCard } from '@/components/shared/kpi-card';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function DashboardClient({ dataset }: { dataset: FullBusinessDataset }) {
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [mpFilter, setMpFilter] = useState('all');

  const { start, end } = useMemo(
    () => resolveDatePresetRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const filteredData = useMemo(
    () => filterDatasetByRange(dataset, start, end, mpFilter),
    [dataset, start, end, mpFilter]
  );

  const pnl = useMemo(() => calculateProfitAndLoss(filteredData), [filteredData]);

  const marketplaceFeesTotal =
    pnl.marketplaceCommissions +
    pnl.forwardShippingFees +
    pnl.closingAndCollectionFees +
    pnl.otherMarketplaceFees +
    pnl.nonRecoverableFeeGst +
    pnl.otherDirectOrderCosts;

  const returnAndLossTotal =
    pnl.returnAndRtoExpenses + pnl.confirmedInventoryWriteOffs - pnl.actualClaimRecoveries;

  const totalCostOutflow =
    pnl.netCogs +
    marketplaceFeesTotal +
    pnl.totalOperatingExpenses +
    pnl.confirmedInventoryWriteOffs -
    pnl.actualClaimRecoveries;

  const lowStockCount = useMemo(
    () =>
      dataset.inventorySummary.filter(
        (s) => s.product_status === 'active' && s.sellable_qty <= s.minimum_stock_alert
      ).length,
    [dataset.inventorySummary]
  );

  const dueDeliveryCheckCount = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    return dataset.orders.filter((o) => {
      if (!['new', 'confirmed', 'packed', 'shipped'].includes(o.order_status)) return false;
      if (o.next_reminder_date && o.next_reminder_date > todayStr) return false;
      try {
        return differenceInCalendarDays(now, parseISO(o.order_date)) >= 4;
      } catch {
        return false;
      }
    }).length;
  }, [dataset.orders]);

  // Simple last-6-months Revenue vs Net Profit chart
  const monthlySeries = useMemo(() => {
    const bucketKeys = new Set<string>();
    for (const o of dataset.orders) {
      if (mpFilter === 'all' || o.marketplace_id === mpFilter) {
        bucketKeys.add(o.order_date.slice(0, 7));
      }
    }
    for (const e of dataset.expenses) {
      if (mpFilter === 'all' || e.marketplace_id === mpFilter) {
        bucketKeys.add(e.expense_date.slice(0, 7));
      }
    }
    for (const r of dataset.returns) {
      if (mpFilter === 'all' || r.marketplace_id === mpFilter) {
        bucketKeys.add(r.return_date.slice(0, 7));
      }
    }

    return Array.from(bucketKeys)
      .sort()
      .slice(-6)
      .map((ym) => {
        const mPnl = calculateProfitAndLoss(
          filterDatasetByRange(dataset, `${ym}-01`, `${ym}-31`, mpFilter)
        );
        return {
          month: ym,
          revenue: mPnl.netSalesExclGst,
          profit: mPnl.operatingNetProfit,
        };
      });
  }, [dataset, mpFilter]);

  const recentOrders = filteredData.orders.slice(0, 5);
  const isProfit = pnl.operatingNetProfit >= 0;

  return (
    <div className="space-y-5">
      {/* Simple Header & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Revenue & Profit Overview
          </h1>
          <p className="text-sm text-slate-500">
            Simple summary of your sales, expenses, and actual net profit ({start} to {end})
          </p>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <Select value={preset} onValueChange={(v) => setPreset(v as DatePreset)}>
            <SelectTrigger className="w-full sm:w-40 bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="this_week">This Week</SelectItem>
              <SelectItem value="this_month">This Month</SelectItem>
              <SelectItem value="last_month">Last Month</SelectItem>
              <SelectItem value="this_year">This Year</SelectItem>
              <SelectItem value="all_time">All Time</SelectItem>
              <SelectItem value="custom">Custom Range</SelectItem>
            </SelectContent>
          </Select>

          {preset === 'custom' && (
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <Input
                type="date"
                className="w-full sm:w-36 bg-white"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <Input
                type="date"
                className="w-full sm:w-36 bg-white"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          )}

          <Select value={mpFilter} onValueChange={setMpFilter}>
            <SelectTrigger className="w-full sm:w-44 bg-white">
              <SelectValue placeholder="All Marketplaces" />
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
        </div>
      </div>

      {/* 4 Essential KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          title="Net Revenue"
          value={formatINR(pnl.netSalesExclGst)}
          subtitle="After returns & excl. GST"
          tone="sales"
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <KpiCard
          title="Total Costs & Fees"
          value={formatINR(totalCostOutflow)}
          subtitle="Product + Fees + Expenses"
          tone="loss"
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiCard
          title={isProfit ? 'Net Profit' : 'Net Loss'}
          value={formatINR(pnl.operatingNetProfit)}
          subtitle={`Margin: ${formatPercent(pnl.profitMarginPct)}`}
          tone={isProfit ? 'profit' : 'loss'}
          icon={
            isProfit ? (
              <TrendingUp className="h-4 w-4" />
            ) : (
              <TrendingDown className="h-4 w-4" />
            )
          }
        />
        <KpiCard
          title="Orders"
          value={String(pnl.totalOrders)}
          subtitle={`${pnl.deliveredOrders} Delivered · ${pnl.customerReturnCount + pnl.rtoOrderCount} Ret/RTO`}
          tone="default"
          icon={<ShoppingCart className="h-4 w-4" />}
        />
      </div>

      {/* Quick Action Strip for Daily Use */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="primary" size="sm">
            <Link href="/orders/import-labels">
              <FileUp className="h-4 w-4" />
              Upload Daily Label PDF
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/orders/new">+ Manual Order</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/expenses">+ Add Expense</Link>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dueDeliveryCheckCount > 0 && (
            <Link
              href="/delivery-check"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-full px-3 py-1 hover:bg-blue-100"
            >
              <BellRing className="h-3.5 w-3.5" />
              {dueDeliveryCheckCount} order(s) need 4-day delivery check →
            </Link>
          )}
          {lowStockCount > 0 && (
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-3 py-1 hover:bg-amber-100"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {lowStockCount} SKU(s) low on stock
            </Link>
          )}
        </div>
      </div>

      {/* Simple Profit & Loss Breakdown + Monthly Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle>How Your Profit Adds Up</CardTitle>
            <Link
              href="/profit-loss"
              className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1"
            >
              Full P&L <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Net Revenue (Sales - Returns)</span>
              <span className="font-semibold text-blue-600">
                {formatINR(pnl.netSalesExclGst)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Less: Product Cost (COGS)</span>
              <span className="font-medium text-slate-800">-{formatINR(pnl.netCogs)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Less: Marketplace Fees</span>
              <span className="font-medium text-red-600">
                -{formatINR(marketplaceFeesTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Less: Business Expenses</span>
              <span className="font-medium text-red-600">
                -{formatINR(pnl.totalOperatingExpenses - pnl.returnAndRtoExpenses)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Less: Return, RTO & Damage Losses</span>
              <span className="font-medium text-red-600">
                {returnAndLossTotal >= 0
                  ? `-${formatINR(returnAndLossTotal)}`
                  : `+${formatINR(Math.abs(returnAndLossTotal))}`}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base">
              <span className="font-bold text-slate-900">
                {isProfit ? 'Actual Net Profit' : 'Actual Net Loss'}
              </span>
              <span
                className={`font-bold ${isProfit ? 'text-emerald-600' : 'text-red-600'}`}
              >
                {formatINR(pnl.operatingNetProfit)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Monthly Revenue vs Net Profit</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-64 min-w-0">
            {monthlySeries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Add orders or upload a label PDF to see your monthly Revenue vs Profit trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                  <Legend />
                  <Bar dataKey="revenue" name="Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" name="Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Marketplace Summary + Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle>By Marketplace</CardTitle>
            <Link
              href="/profit-loss/marketplace-wise"
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Details →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pnl.marketplaceBreakdown.map((m) => (
              <div
                key={m.marketplaceId}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-slate-900">{m.marketplaceName}</p>
                  <p className="text-xs text-slate-500">
                    {m.totalOrders} orders · Rev {formatINR(m.netSalesExclGst)}
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={`font-bold ${
                      m.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {formatINR(m.netProfit)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatPercent(m.profitMarginPct)} margin
                  </p>
                </div>
              </div>
            ))}
            {pnl.marketplaceBreakdown.length === 0 && (
              <p className="text-xs text-slate-500 py-4 text-center">
                No marketplace orders in this date range.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle>Recent Orders</CardTitle>
            <Link href="/orders" className="text-xs font-medium text-blue-600 hover:underline">
              View All →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentOrders.map((o) => (
              <Link
                key={o.id}
                href={`/orders/${o.id}`}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 text-sm hover:border-blue-200 transition-colors"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-blue-600 truncate">
                    {o.marketplace_order_id}
                  </p>
                  <p className="text-xs text-slate-500">
                    {o.marketplace_name} · {formatDateIN(o.order_date)}
                  </p>
                </div>
                <Badge variant="outline" className="text-[11px] shrink-0">
                  {ORDER_STATUS_LABELS[o.order_status] || o.order_status}
                </Badge>
              </Link>
            ))}
            {recentOrders.length === 0 && (
              <p className="text-xs text-slate-500 py-4 text-center">
                No orders yet in this period.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

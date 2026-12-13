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
  Plus,
  ReceiptIndianRupee,
  Store,
  Calculator,
  BarChart3,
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

function getMarketplaceAccent(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes('meesho')) return 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200';
  if (lower.includes('flipkart')) return 'bg-sky-50 text-sky-700 border-sky-200';
  if (lower.includes('amazon')) return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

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
      {/* Header & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <span>Revenue & Profit Overview</span>
          </h1>
          <p className="text-sm text-slate-500">
            Clear view of your sales, expenses, and actual net profit ({start} to {end})
          </p>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <Select value={preset} onValueChange={(v) => setPreset(v as DatePreset)}>
            <SelectTrigger className="w-full sm:w-40 bg-white rounded-xl">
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
            <SelectTrigger className="w-full sm:w-44 bg-white rounded-xl">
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

      {/* Hero Summary + Quick Actions */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 p-4 sm:p-5 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-200">
              {isProfit ? 'Net Profit Status' : 'Net Loss Alert'}
            </span>
            <div className="flex flex-wrap items-baseline gap-3">
              <p
                className={`text-2xl sm:text-3xl font-bold tabular-nums ${
                  isProfit ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatINR(pnl.operatingNetProfit)}
              </p>
              <span className="text-xs sm:text-sm text-slate-300">
                on {formatINR(pnl.netSalesExclGst)} revenue ({formatPercent(pnl.profitMarginPct)} margin)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/orders/import-labels">
                <FileUp className="h-4 w-4" />
                Upload Label PDF
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              className="bg-white/10 text-white hover:bg-white/20 border border-white/15"
            >
              <Link href="/orders/new">
                <Plus className="h-4 w-4" />
                Manual Order
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              className="bg-white/10 text-white hover:bg-white/20 border border-white/15"
            >
              <Link href="/expenses">
                <ReceiptIndianRupee className="h-4 w-4" />
                Add Expense
              </Link>
            </Button>
          </div>
        </div>

        {(dueDeliveryCheckCount > 0 || lowStockCount > 0) && (
          <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap gap-2">
            {dueDeliveryCheckCount > 0 && (
              <Link
                href="/delivery-check"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-200 bg-amber-500/20 border border-amber-400/30 rounded-full px-3 py-1 hover:bg-amber-500/30 transition-colors"
              >
                <BellRing className="h-3.5 w-3.5 text-amber-300" />
                {dueDeliveryCheckCount} order(s) need 4-day delivery check →
              </Link>
            )}
            {lowStockCount > 0 && (
              <Link
                href="/inventory"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-200 bg-rose-500/20 border border-rose-400/30 rounded-full px-3 py-1 hover:bg-rose-500/30 transition-colors"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />
                {lowStockCount} SKU(s) low on stock
              </Link>
            )}
          </div>
        )}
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
          tone="pending"
          icon={<ShoppingCart className="h-4 w-4" />}
        />
      </div>

      {/* Simple Profit & Loss Breakdown + Monthly Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Calculator className="h-4 w-4" />
              </div>
              <span>How Your Profit Adds Up</span>
            </CardTitle>
            <Link
              href="/profit-loss"
              className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
            >
              Full P&L <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-indigo-50/50 px-3 py-2">
              <span className="text-slate-700 font-medium">Net Revenue (Sales - Returns)</span>
              <span className="font-bold text-indigo-600 tabular-nums">
                {formatINR(pnl.netSalesExclGst)}
              </span>
            </div>
            <div className="flex items-center justify-between px-3">
              <span className="text-slate-600">Less: Product Cost (COGS)</span>
              <span className="font-medium text-slate-800 tabular-nums">-{formatINR(pnl.netCogs)}</span>
            </div>
            <div className="flex items-center justify-between px-3">
              <span className="text-slate-600">Less: Marketplace Fees</span>
              <span className="font-medium text-rose-600 tabular-nums">
                -{formatINR(marketplaceFeesTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between px-3">
              <span className="text-slate-600">Less: Business Expenses</span>
              <span className="font-medium text-rose-600 tabular-nums">
                -{formatINR(pnl.totalOperatingExpenses - pnl.returnAndRtoExpenses)}
              </span>
            </div>
            <div className="flex items-center justify-between px-3">
              <span className="text-slate-600">Less: Return, RTO & Damage Losses</span>
              <span className="font-medium text-rose-600 tabular-nums">
                {returnAndLossTotal >= 0
                  ? `-${formatINR(returnAndLossTotal)}`
                  : `+${formatINR(Math.abs(returnAndLossTotal))}`}
              </span>
            </div>
            <div
              className={`flex items-center justify-between rounded-xl px-3.5 py-3 text-base border ${
                isProfit
                  ? 'bg-emerald-50/70 border-emerald-200/80'
                  : 'bg-rose-50/70 border-rose-200/80'
              }`}
            >
              <span className="font-bold text-slate-900">
                {isProfit ? 'Actual Net Profit' : 'Actual Net Loss'}
              </span>
              <span
                className={`font-bold tabular-nums ${
                  isProfit ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatINR(pnl.operatingNetProfit)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <BarChart3 className="h-4 w-4" />
              </div>
              <span>Monthly Revenue vs Net Profit</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-64 min-w-0">
            {monthlySeries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Upload a label PDF or add orders to see your monthly Revenue vs Profit trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip
                    formatter={(val) => formatINR(Number(val))}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                    }}
                  />
                  <Legend />
                  <Bar dataKey="revenue" name="Revenue" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="profit" name="Net Profit" fill="#10b981" radius={[6, 6, 0, 0]} />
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
            <CardTitle className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-fuchsia-50 text-fuchsia-600 flex items-center justify-center">
                <Store className="h-4 w-4" />
              </div>
              <span>By Marketplace</span>
            </CardTitle>
            <Link
              href="/profit-loss/marketplace-wise"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Details →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pnl.marketplaceBreakdown.map((m) => (
              <div
                key={m.marketplaceId}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-sm hover:border-slate-200 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold shrink-0 ${getMarketplaceAccent(
                      m.marketplaceName
                    )}`}
                  >
                    {m.marketplaceName}
                  </span>
                  <p className="text-xs text-slate-500 truncate">
                    {m.totalOrders} orders · Rev {formatINR(m.netSalesExclGst)}
                  </p>
                </div>
                <div className="text-right shrink-0 ml-2">
                  <p
                    className={`font-bold tabular-nums ${
                      m.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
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
            <CardTitle className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                <ShoppingCart className="h-4 w-4" />
              </div>
              <span>Recent Orders</span>
            </CardTitle>
            <Link href="/orders" className="text-xs font-semibold text-indigo-600 hover:underline">
              View All →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentOrders.map((o) => (
              <Link
                key={o.id}
                href={`/orders/${o.id}`}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-sm hover:border-indigo-200 hover:bg-indigo-50/30 transition-colors"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-indigo-600 truncate">
                    {o.marketplace_order_id}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {o.customer_name ? `${o.customer_name} · ` : ''}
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

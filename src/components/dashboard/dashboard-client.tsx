'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  IndianRupee,
  TrendingUp,
  ShoppingCart,
  RotateCcw,
  Truck,
  PackageCheck,
  AlertTriangle,
  Wallet,
} from 'lucide-react';
import { calculateProfitAndLoss } from '@/lib/accounting/engine';
import {
  filterDatasetByRange,
  resolveDatePresetRange,
  type DatePreset,
} from '@/lib/accounting/date-filters';
import { formatDateIN, formatINR, formatPercent } from '@/lib/accounting/format';
import { ORDER_STATUS_LABELS, RETURN_TYPE_LABELS } from '@/lib/accounting/constants';
import type { FullBusinessDataset } from '@/lib/data/business-data';
import { KpiCard } from '@/components/shared/kpi-card';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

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

  // Inventory metrics (always current real-time state from ledger)
  const inventoryStats = useMemo(() => {
    let sellableVal = 0;
    let damagedVal = 0;
    const lowStock: typeof dataset.inventorySummary = [];

    for (const s of dataset.inventorySummary) {
      sellableVal += Number(s.sellable_value || 0);
      damagedVal += Number(s.damaged_value || 0);
      if (s.product_status === 'active' && s.sellable_qty <= s.minimum_stock_alert) {
        lowStock.push(s);
      }
    }
    return { sellableVal, damagedVal, lowStock };
  }, [dataset]);

  const totalFeesAndExpenses =
    pnl.marketplaceCommissions +
    pnl.forwardShippingFees +
    pnl.closingAndCollectionFees +
    pnl.otherMarketplaceFees +
    pnl.nonRecoverableFeeGst +
    pnl.otherDirectOrderCosts +
    pnl.totalOperatingExpenses +
    pnl.confirmedInventoryWriteOffs;

  const returnRate =
    pnl.deliveredOrders > 0 ? (pnl.customerReturnCount / pnl.deliveredOrders) * 100 : 0;
  const rtoRate = pnl.totalOrders > 0 ? (pnl.rtoOrderCount / pnl.totalOrders) * 100 : 0;

  // Monthly trends across last 6 months from real database records
  const monthlySeries = useMemo(() => {
    const months = new Map<
      string,
      {
        month: string;
        sales: number;
        profit: number;
        expenses: number;
        delivered: number;
        returns: number;
        rto: number;
      }
    >();

    // Collect distinct YYYY-MM buckets from orders, returns, expenses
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

    const sortedMonths = Array.from(bucketKeys).sort().slice(-6);
    for (const ym of sortedMonths) {
      const mStart = `${ym}-01`;
      const mEnd = `${ym}-31`;
      const mDataset = filterDatasetByRange(dataset, mStart, mEnd, mpFilter);
      const mPnl = calculateProfitAndLoss(mDataset);
      months.set(ym, {
        month: ym,
        sales: mPnl.netSalesExclGst,
        profit: mPnl.operatingNetProfit,
        expenses:
          mPnl.totalOperatingExpenses +
          mPnl.marketplaceCommissions +
          mPnl.forwardShippingFees +
          mPnl.closingAndCollectionFees +
          mPnl.otherMarketplaceFees,
        delivered: mPnl.deliveredOrders,
        returns: mPnl.customerReturnCount,
        rto: mPnl.rtoOrderCount,
      });
    }

    return Array.from(months.values());
  }, [dataset, mpFilter]);

  const inventoryValuationChart = useMemo(
    () =>
      dataset.inventorySummary
        .filter((s) => s.sellable_value > 0 || s.damaged_value > 0)
        .slice(0, 8)
        .map((s) => ({
          sku: s.sku,
          sellable: Number(s.sellable_value),
          damaged: Number(s.damaged_value),
        })),
    [dataset.inventorySummary]
  );

  const topProfitableProducts = useMemo(
    () =>
      [...pnl.productBreakdown]
        .filter((p) => p.contributionProfit > 0)
        .sort((a, b) => b.contributionProfit - a.contributionProfit)
        .slice(0, 5),
    [pnl.productBreakdown]
  );

  const lossProducts = useMemo(
    () =>
      [...pnl.productBreakdown]
        .filter((p) => p.contributionProfit < 0)
        .sort((a, b) => a.contributionProfit - b.contributionProfit)
        .slice(0, 5),
    [pnl.productBreakdown]
  );

  const pendingClaims = useMemo(
    () =>
      dataset.claims
        .filter((c) => ['pending', 'approved', 'partially_approved'].includes(c.claim_status))
        .slice(0, 5),
    [dataset.claims]
  );

  const recentOrders = filteredData.orders.slice(0, 6);
  const recentReturns = filteredData.returns.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Header + Global Date & Marketplace Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Seller Dashboard</h1>
          <p className="text-sm text-slate-500">
            Live business performance computed directly from your ledger ({start} to {end})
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

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7 gap-3">
        <KpiCard
          title="Gross Sales"
          value={formatINR(pnl.grossSalesExclGst)}
          subtitle="Excl. output GST"
          tone="sales"
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <KpiCard
          title="Net Revenue"
          value={formatINR(pnl.netSalesExclGst)}
          subtitle="After reversals"
          tone="sales"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiCard
          title="Gross Profit"
          value={formatINR(pnl.grossProfit)}
          subtitle={`COGS: ${formatINR(pnl.netCogs)}`}
          tone={pnl.grossProfit >= 0 ? 'profit' : 'loss'}
        />
        <KpiCard
          title="Total Expenses"
          value={formatINR(totalFeesAndExpenses)}
          subtitle="Fees + Ops + Loss"
          tone="loss"
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiCard
          title="Net Profit"
          value={formatINR(pnl.operatingNetProfit)}
          subtitle={`Margin: ${formatPercent(pnl.profitMarginPct)}`}
          tone={pnl.operatingNetProfit >= 0 ? 'profit' : 'loss'}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiCard
          title="Sellable Stock"
          value={formatINR(inventoryStats.sellableVal)}
          subtitle="Live valuation"
          tone="profit"
          icon={<PackageCheck className="h-4 w-4" />}
        />
        <KpiCard
          title="Damaged Stock"
          value={formatINR(inventoryStats.damagedVal)}
          subtitle="Non-sellable"
          tone="loss"
          icon={<AlertTriangle className="h-4 w-4" />}
        />
      </div>

      {/* Order & Return Funnel KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <KpiCard
          title="Total Orders"
          value={String(pnl.totalOrders)}
          icon={<ShoppingCart className="h-4 w-4" />}
        />
        <KpiCard title="Delivered" value={String(pnl.deliveredOrders)} tone="profit" />
        <KpiCard title="Cancelled" value={String(pnl.cancelledOrders)} />
        <KpiCard
          title="Cust. Returns"
          value={String(pnl.customerReturnCount)}
          tone="pending"
          icon={<RotateCcw className="h-4 w-4" />}
        />
        <KpiCard
          title="RTO Orders"
          value={String(pnl.rtoOrderCount)}
          tone="pending"
          icon={<Truck className="h-4 w-4" />}
        />
        <KpiCard title="Return Rate" value={formatPercent(returnRate)} tone="pending" />
        <KpiCard title="RTO Rate" value={formatPercent(rtoRate)} tone="pending" />
      </div>

      {/* Charts Section (8 Charts) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Monthly Sales vs Profit */}
        <Card>
          <CardHeader>
            <CardTitle>1. Monthly Sales vs Net Profit</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {monthlySeries.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                  <Legend />
                  <Bar dataKey="sales" name="Net Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" name="Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 2. Marketplace-wise Sales */}
        <Card>
          <CardHeader>
            <CardTitle>2. Marketplace-wise Net Sales</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {pnl.marketplaceBreakdown.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pnl.marketplaceBreakdown}
                    dataKey="netSalesExclGst"
                    nameKey="marketplaceName"
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    label={(e) => `${e.name}: ${formatINR(e.value)}`}
                  >
                    {pnl.marketplaceBreakdown.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 3. Marketplace-wise Net Profit */}
        <Card>
          <CardHeader>
            <CardTitle>3. Marketplace-wise Net Profit</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {pnl.marketplaceBreakdown.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pnl.marketplaceBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="marketplaceName" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                  <Bar dataKey="netProfit" name="Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 4. Product-wise Profit */}
        <Card>
          <CardHeader>
            <CardTitle>4. SKU / Product-wise Profit</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {pnl.productBreakdown.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pnl.productBreakdown.slice(0, 8)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" fontSize={12} />
                  <YAxis dataKey="sku" type="category" width={100} fontSize={11} />
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                  <Bar
                    dataKey="contributionProfit"
                    name="Profit"
                    fill="#2563eb"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 5. Returns vs Delivered Orders */}
        <Card>
          <CardHeader>
            <CardTitle>5. Returns vs Delivered Orders</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {monthlySeries.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="delivered" name="Delivered" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="returns" name="Cust. Returns" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 6. RTO Trends */}
        <Card>
          <CardHeader>
            <CardTitle>6. Monthly RTO Trends</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {monthlySeries.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="rto"
                    name="RTO Orders"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 7. Monthly Expenses */}
        <Card>
          <CardHeader>
            <CardTitle>7. Monthly Fees & Operating Expenses</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {monthlySeries.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                  <Line
                    type="monotone"
                    dataKey="expenses"
                    name="Total Expenses"
                    stroke="#ef4444"
                    strokeWidth={2.5}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* 8. Inventory Valuation */}
        <Card>
          <CardHeader>
            <CardTitle>8. Inventory Valuation by SKU</CardTitle>
          </CardHeader>
          <CardContent className="h-60 sm:h-72 min-w-0">
            {inventoryValuationChart.length === 0 ? (
              <NoChartData />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={inventoryValuationChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="sku" fontSize={11} />
                  <YAxis fontSize={12} />
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                  <Legend />
                  <Bar
                    dataKey="sellable"
                    name="Sellable Value"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="damaged"
                    name="Damaged Value"
                    fill="#ef4444"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Operational Widgets Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Orders */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Orders</CardTitle>
            <Link href="/orders" className="text-xs font-medium text-blue-600 hover:underline">
              View All →
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order Ref</TableHead>
                  <TableHead>Marketplace</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentOrders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      <Link
                        href={`/orders/${o.id}`}
                        className="font-mono text-xs font-semibold text-blue-600 hover:underline"
                      >
                        {o.marketplace_order_id}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">{o.marketplace_name}</TableCell>
                    <TableCell className="text-xs">{formatDateIN(o.order_date)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[11px]">
                        {ORDER_STATUS_LABELS[o.order_status] || o.order_status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {recentOrders.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-slate-500">
                      No orders in selected range.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Recent Returns */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Returns & RTO</CardTitle>
            <Link href="/returns" className="text-xs font-medium text-blue-600 hover:underline">
              View All →
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Return #</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Inspection</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentReturns.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link
                        href={`/returns/${r.id}`}
                        className="font-mono text-xs font-semibold text-blue-600 hover:underline"
                      >
                        {r.return_number}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">
                      {RETURN_TYPE_LABELS[r.return_type] || r.return_type}
                    </TableCell>
                    <TableCell className="text-xs">{formatDateIN(r.return_date)}</TableCell>
                    <TableCell>
                      <Badge variant={r.inspection_status === 'inspected' ? 'profit' : 'pending'}>
                        {r.inspection_status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {recentReturns.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-6 text-xs text-slate-500">
                      No returns in selected range.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Bottom 4 Actionable Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Pending Marketplace Claims</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {pendingClaims.map((c) => (
              <div key={c.id} className="flex justify-between border-b border-slate-100 pb-1.5">
                <span className="font-mono">{c.claim_reference}</span>
                <span className="font-semibold text-amber-600">{formatINR(c.claim_amount)}</span>
              </div>
            ))}
            {pendingClaims.length === 0 && (
              <p className="text-slate-500">No pending claims.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Low-Stock Products</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {inventoryStats.lowStock.slice(0, 5).map((s) => (
              <div
                key={s.product_id}
                className="flex justify-between border-b border-slate-100 pb-1.5"
              >
                <span className="font-mono">{s.sku}</span>
                <Badge variant="pending">{s.sellable_qty} left</Badge>
              </div>
            ))}
            {inventoryStats.lowStock.length === 0 && (
              <p className="text-slate-500">All SKUs above minimum threshold.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Top Profitable SKUs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {topProfitableProducts.map((p) => (
              <div
                key={p.productId}
                className="flex justify-between border-b border-slate-100 pb-1.5"
              >
                <span className="font-mono">{p.sku}</span>
                <span className="font-semibold text-emerald-600">
                  {formatINR(p.contributionProfit)}
                </span>
              </div>
            ))}
            {topProfitableProducts.length === 0 && (
              <p className="text-slate-500">No profitable sales yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Loss-Making SKUs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {lossProducts.map((p) => (
              <div
                key={p.productId}
                className="flex justify-between border-b border-slate-100 pb-1.5"
              >
                <span className="font-mono">{p.sku}</span>
                <span className="font-semibold text-red-600">
                  {formatINR(p.contributionProfit)}
                </span>
              </div>
            ))}
            {lossProducts.length === 0 && (
              <p className="text-slate-500">No loss-making SKUs in this period.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function NoChartData() {
  return (
    <div className="flex h-full items-center justify-center text-xs text-slate-400">
      No transaction data available for this period yet.
    </div>
  );
}

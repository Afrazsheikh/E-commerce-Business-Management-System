'use client';

import { useMemo, useState } from 'react';
import { Download, Printer, Search } from 'lucide-react';
import { calculateProfitAndLoss } from '@/lib/accounting/engine';
import { filterDatasetByRange } from '@/lib/accounting/date-filters';
import { formatINR } from '@/lib/accounting/format';
import {
  CLAIM_STATUS_LABELS,
  CONDITION_LABELS,
  EXPENSE_CATEGORY_LABELS,
  RETURN_TYPE_LABELS,
} from '@/lib/accounting/constants';
import { exportToCsv, exportToExcel, type ExportColumn } from '@/lib/export/exporters';
import type { FullBusinessDataset } from '@/lib/data/business-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type ReportType =
  | 'daily_sales'
  | 'monthly_sales'
  | 'monthly_pnl'
  | 'yearly_pnl'
  | 'product_profit'
  | 'sku_profit'
  | 'marketplace_profit'
  | 'customer_returns'
  | 'rto_report'
  | 'wrong_returns'
  | 'damaged_inventory'
  | 'inventory_valuation'
  | 'low_stock'
  | 'settlements'
  | 'expenses'
  | 'gst_summary'
  | 'claims_recovery';

const REPORT_OPTIONS: { value: ReportType; label: string }[] = [
  { value: 'daily_sales', label: '1. Daily Sales Report' },
  { value: 'monthly_sales', label: '2. Monthly Sales Report' },
  { value: 'monthly_pnl', label: '3. Monthly Profit & Loss' },
  { value: 'yearly_pnl', label: '4. Yearly Profit & Loss' },
  { value: 'product_profit', label: '5. Product-wise Profit' },
  { value: 'sku_profit', label: '6. SKU-wise Profit' },
  { value: 'marketplace_profit', label: '7. Marketplace-wise Profit' },
  { value: 'customer_returns', label: '8. Customer Return Report' },
  { value: 'rto_report', label: '9. RTO Report' },
  { value: 'wrong_returns', label: '10. Wrong Return Report' },
  { value: 'damaged_inventory', label: '11. Damaged Inventory Report' },
  { value: 'inventory_valuation', label: '12. Inventory Valuation Report' },
  { value: 'low_stock', label: '13. Low Stock Report' },
  { value: 'settlements', label: '14. Marketplace Settlement Report' },
  { value: 'expenses', label: '15. Expense Report' },
  { value: 'gst_summary', label: '16. GST Summary Report' },
  { value: 'claims_recovery', label: '17. Claims & Recovery Report' },
];

type GenericRow = Record<string, string | number>;

export function ReportsClient({ dataset }: { dataset: FullBusinessDataset }) {
  const [reportType, setReportType] = useState<ReportType>('daily_sales');
  const [startDate, setStartDate] = useState('2025-01-01');
  const [endDate, setEndDate] = useState('2027-12-31');
  const [mpFilter, setMpFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(false);

  const filteredData = useMemo(
    () => filterDatasetByRange(dataset, startDate, endDate, mpFilter),
    [dataset, startDate, endDate, mpFilter]
  );

  const pnl = useMemo(() => calculateProfitAndLoss(filteredData), [filteredData]);
  const mpMap = useMemo(
    () => new Map(dataset.marketplaces.map((m) => [m.id, m.name])),
    [dataset.marketplaces]
  );
  const orderMap = useMemo(
    () => new Map(dataset.orders.map((o) => [o.id, o])),
    [dataset.orders]
  );

  const { columns, rows } = useMemo((): {
    columns: ExportColumn<GenericRow>[];
    rows: GenericRow[];
  } => {
    switch (reportType) {
      case 'daily_sales':
      case 'monthly_sales': {
        const keyLen = reportType === 'daily_sales' ? 10 : 7;
        const grouped = new Map<
          string,
          { period: string; orders: number; delivered: number; netSales: number; gst: number }
        >();
        for (const o of filteredData.orders) {
          const period = o.order_date.slice(0, keyLen);
          const cur = grouped.get(period) || {
            period,
            orders: 0,
            delivered: 0,
            netSales: 0,
            gst: 0,
          };
          cur.orders += 1;
          if (['delivered', 'customer_returned', 'replacement'].includes(o.order_status)) {
            cur.delivered += 1;
            const items = filteredData.orderItems.filter((oi) => oi.order_id === o.id);
            cur.netSales += items.reduce((s, i) => s + Number(i.taxable_value || 0), 0);
            cur.gst += items.reduce((s, i) => s + Number(i.gst_amount || 0), 0);
          }
          grouped.set(period, cur);
        }
        return {
          columns: [
            { header: reportType === 'daily_sales' ? 'Date' : 'Month', key: 'period', width: 16 },
            { header: 'Total Orders', key: 'orders', width: 14 },
            { header: 'Delivered', key: 'delivered', width: 14 },
            { header: 'Taxable Sales (INR)', key: 'netSales', width: 18 },
            { header: 'Output GST (INR)', key: 'gst', width: 16 },
          ],
          rows: Array.from(grouped.values()).map((r) => ({
            period: r.period,
            orders: r.orders,
            delivered: r.delivered,
            netSales: Number(r.netSales.toFixed(2)),
            gst: Number(r.gst.toFixed(2)),
          })),
        };
      }

      case 'monthly_pnl':
      case 'yearly_pnl': {
        const keyLen = reportType === 'monthly_pnl' ? 7 : 4;
        const periods = new Set<string>();
        filteredData.orders.forEach((o) => periods.add(o.order_date.slice(0, keyLen)));
        filteredData.expenses.forEach((e) => periods.add(e.expense_date.slice(0, keyLen)));
        filteredData.returns.forEach((r) => periods.add(r.return_date.slice(0, keyLen)));

        const out: GenericRow[] = [];
        for (const p of Array.from(periods).sort()) {
          const pStart = reportType === 'monthly_pnl' ? `${p}-01` : `${p}-01-01`;
          const pEnd = reportType === 'monthly_pnl' ? `${p}-31` : `${p}-12-31`;
          const sub = calculateProfitAndLoss(filterDatasetByRange(dataset, pStart, pEnd, mpFilter));
          out.push({
            period: p,
            net_sales: sub.netSalesExclGst,
            net_cogs: sub.netCogs,
            gross_profit: sub.grossProfit,
            mp_fees:
              sub.marketplaceCommissions +
              sub.forwardShippingFees +
              sub.closingAndCollectionFees +
              sub.otherMarketplaceFees +
              sub.nonRecoverableFeeGst,
            operating_expenses: sub.totalOperatingExpenses,
            write_offs: sub.confirmedInventoryWriteOffs,
            recoveries: sub.actualClaimRecoveries,
            net_profit: sub.operatingNetProfit,
          });
        }
        return {
          columns: [
            { header: 'Period', key: 'period', width: 14 },
            { header: 'Net Sales', key: 'net_sales', width: 14 },
            { header: 'Net COGS', key: 'net_cogs', width: 14 },
            { header: 'Gross Profit', key: 'gross_profit', width: 14 },
            { header: 'MP Fees', key: 'mp_fees', width: 14 },
            { header: 'Op. Expenses', key: 'operating_expenses', width: 14 },
            { header: 'Write-offs', key: 'write_offs', width: 12 },
            { header: 'Recoveries', key: 'recoveries', width: 12 },
            { header: 'Net Profit', key: 'net_profit', width: 14 },
          ],
          rows: out,
        };
      }

      case 'product_profit':
      case 'sku_profit':
        return {
          columns: [
            { header: 'SKU', key: 'sku', width: 18 },
            { header: 'Product Name', key: 'productName', width: 26 },
            { header: 'Units Sold', key: 'unitsSold', width: 12 },
            { header: 'Returned', key: 'unitsReturned', width: 12 },
            { header: 'Net Sales', key: 'netSalesExclGst', width: 14 },
            { header: 'Net COGS', key: 'netCogs', width: 14 },
            { header: 'Profit', key: 'contributionProfit', width: 14 },
            { header: 'Margin %', key: 'profitMarginPct', width: 12 },
          ],
          rows: pnl.productBreakdown.map((p) => ({
            sku: p.sku,
            productName: p.productName,
            unitsSold: p.unitsSold,
            unitsReturned: p.unitsReturned,
            netSalesExclGst: p.netSalesExclGst,
            netCogs: p.netCogs,
            contributionProfit: p.contributionProfit,
            profitMarginPct: p.profitMarginPct,
          })),
        };

      case 'marketplace_profit':
        return {
          columns: [
            { header: 'Marketplace', key: 'marketplaceName', width: 16 },
            { header: 'Orders', key: 'totalOrders', width: 10 },
            { header: 'Delivered', key: 'deliveredOrders', width: 12 },
            { header: 'Net Sales', key: 'netSalesExclGst', width: 14 },
            { header: 'COGS', key: 'netCogs', width: 14 },
            { header: 'MP Fees', key: 'marketplaceFees', width: 14 },
            { header: 'Return/RTO Cost', key: 'returnAndRtoExpenses', width: 16 },
            { header: 'Net Profit', key: 'netProfit', width: 14 },
          ],
          rows: pnl.marketplaceBreakdown.map((m) => ({
            marketplaceName: m.marketplaceName,
            totalOrders: m.totalOrders,
            deliveredOrders: m.deliveredOrders,
            netSalesExclGst: m.netSalesExclGst,
            netCogs: m.netCogs,
            marketplaceFees: m.marketplaceFees,
            returnAndRtoExpenses: m.returnAndRtoExpenses,
            netProfit: m.netProfit,
          })),
        };

      case 'customer_returns':
      case 'rto_report':
      case 'wrong_returns': {
        const filteredRets = filteredData.returns.filter((r) => {
          if (reportType === 'rto_report') return r.return_type === 'rto';
          if (reportType === 'wrong_returns')
            return r.return_type === 'wrong_product_return' || r.return_type === 'empty_box_return';
          return r.return_type !== 'rto';
        });
        return {
          columns: [
            { header: 'Return #', key: 'return_number', width: 18 },
            { header: 'Date', key: 'return_date', width: 14 },
            { header: 'Marketplace', key: 'marketplace', width: 14 },
            { header: 'Order Ref', key: 'order_ref', width: 18 },
            { header: 'Type', key: 'type', width: 20 },
            { header: 'SKUs & Condition', key: 'skus', width: 32 },
            { header: 'Return Charges', key: 'charges', width: 14 },
            { header: 'Inspection', key: 'inspection', width: 16 },
          ],
          rows: filteredRets.map((r) => {
            const ord = orderMap.get(r.order_id);
            const rItems = filteredData.returnItems.filter((ri) => ri.return_id === r.id);
            return {
              return_number: r.return_number,
              return_date: r.return_date,
              marketplace: mpMap.get(r.marketplace_id) || '',
              order_ref: ord?.marketplace_order_id || '',
              type: RETURN_TYPE_LABELS[r.return_type] || r.return_type,
              skus: rItems
                .map(
                  (i) =>
                    `${i.sku}×${i.return_quantity} (${CONDITION_LABELS[i.product_condition] || i.product_condition})`
                )
                .join('; '),
              charges: Number(
                (
                  Number(r.return_shipping_fee) +
                  Number(r.other_marketplace_charges) +
                  Number(r.marketplace_fee_gst)
                ).toFixed(2)
              ),
              inspection: r.inspection_status,
            };
          }),
        };
      }

      case 'damaged_inventory':
      case 'inventory_valuation':
      case 'low_stock': {
        const list = dataset.inventorySummary.filter((s) => {
          if (reportType === 'damaged_inventory') return s.damaged_qty > 0;
          if (reportType === 'low_stock') return s.sellable_qty <= s.minimum_stock_alert;
          return true;
        });
        return {
          columns: [
            { header: 'SKU', key: 'sku', width: 18 },
            { header: 'Product Name', key: 'product_name', width: 28 },
            { header: 'Sellable Qty', key: 'sellable_qty', width: 12 },
            { header: 'Damaged Qty', key: 'damaged_qty', width: 12 },
            { header: 'Min Alert', key: 'minimum_stock_alert', width: 12 },
            { header: 'Avg Cost', key: 'average_cost', width: 14 },
            { header: 'Sellable Value', key: 'sellable_value', width: 16 },
            { header: 'Damaged Value', key: 'damaged_value', width: 16 },
          ],
          rows: list.map((s) => ({
            sku: s.sku,
            product_name: s.product_name,
            sellable_qty: s.sellable_qty,
            damaged_qty: s.damaged_qty,
            minimum_stock_alert: s.minimum_stock_alert,
            average_cost: s.average_cost,
            sellable_value: s.sellable_value,
            damaged_value: s.damaged_value,
          })),
        };
      }

      case 'settlements':
        return {
          columns: [
            { header: 'Settlement #', key: 'settlement_number', width: 18 },
            { header: 'Marketplace', key: 'marketplace', width: 14 },
            { header: 'Reference', key: 'settlement_reference', width: 18 },
            { header: 'Date', key: 'settlement_date', width: 14 },
            { header: 'Expected Payout', key: 'net_payout', width: 16 },
            { header: 'Bank Received', key: 'actual_bank_received', width: 16 },
            { header: 'TDS+TCS', key: 'tds_tcs', width: 14 },
            { header: 'Difference', key: 'difference', width: 14 },
          ],
          rows: (filteredData.settlements || []).map((s) => ({
            settlement_number: s.settlement_number,
            marketplace: mpMap.get(s.marketplace_id) || '',
            settlement_reference: s.settlement_reference,
            settlement_date: s.settlement_date,
            net_payout: s.net_payout,
            actual_bank_received: s.actual_bank_received,
            tds_tcs: Number(s.tds_amount) + Number(s.tcs_amount),
            difference: s.difference,
          })),
        };

      case 'expenses':
        return {
          columns: [
            { header: 'Expense #', key: 'expense_number', width: 18 },
            { header: 'Date', key: 'expense_date', width: 14 },
            { header: 'Category', key: 'category', width: 18 },
            { header: 'Description', key: 'description', width: 28 },
            { header: 'Before GST', key: 'amount_before_gst', width: 14 },
            { header: 'GST', key: 'gst_amount', width: 12 },
            { header: 'Total', key: 'total_amount', width: 14 },
            { header: 'ITC', key: 'itc', width: 10 },
          ],
          rows: filteredData.expenses.map((e) => ({
            expense_number: e.expense_number,
            expense_date: e.expense_date,
            category: EXPENSE_CATEGORY_LABELS[e.category] || e.category,
            description: e.description,
            amount_before_gst: e.amount_before_gst,
            gst_amount: e.gst_amount,
            total_amount: e.total_amount,
            itc: e.itc_eligible ? 'Yes' : 'No',
          })),
        };

      case 'gst_summary': {
        const purchaseInputGst = dataset.purchases
          .filter(
            (p) =>
              p.receipt_status === 'received' &&
              p.itc_eligible &&
              p.purchase_date >= startDate &&
              p.purchase_date <= endDate
          )
          .reduce(
            (s, p) => s + Number(p.cgst_amount) + Number(p.sgst_amount) + Number(p.igst_amount),
            0
          );

        return {
          columns: [
            { header: 'GST Component', key: 'component', width: 40 },
            { header: 'Amount (INR)', key: 'amount', width: 20 },
            { header: 'Tax Treatment', key: 'note', width: 34 },
          ],
          rows: [
            {
              component: 'Sales Output GST Collected',
              amount: pnl.outputGstCollected,
              note: 'From delivered taxable orders',
            },
            {
              component: 'Less: Sales Output GST Reversed (Returns)',
              amount: -pnl.outputGstReversed,
              note: 'Credit notes / customer returns',
            },
            {
              component: 'Net Output GST Liability',
              amount: pnl.netOutputGst,
              note: 'Gross output tax before ITC',
            },
            {
              component: 'Purchase Input GST (ITC Eligible)',
              amount: Number(purchaseInputGst.toFixed(2)),
              note: 'From received stock invoices',
            },
            {
              component: 'Expense Input GST (ITC Eligible)',
              amount: pnl.inputGstFromExpenses,
              note: 'From ITC-marked business expenses',
            },
            {
              component: 'Marketplace Fee GST (ITC Eligible)',
              amount: pnl.recoverableFeeGstItc,
              note: 'Marked eligible on order items',
            },
            {
              component: 'Marketplace Fee GST (Non-Recoverable)',
              amount: pnl.nonRecoverableFeeGst,
              note: 'Expensed in P&L (not ITC)',
            },
          ],
        };
      }

      case 'claims_recovery':
        return {
          columns: [
            { header: 'Claim Ref', key: 'claim_reference', width: 18 },
            { header: 'Marketplace', key: 'marketplace', width: 14 },
            { header: 'Filed Date', key: 'filed_date', width: 14 },
            { header: 'Claim Amount', key: 'claim_amount', width: 14 },
            { header: 'Approved Amount', key: 'approved_amount', width: 16 },
            { header: 'Actual Recovery', key: 'actual_recovery_amount', width: 16 },
            { header: 'Status', key: 'status', width: 16 },
          ],
          rows: filteredData.claims.map((c) => ({
            claim_reference: c.claim_reference,
            marketplace: mpMap.get(c.marketplace_id) || '',
            filed_date: c.filed_date || '',
            claim_amount: c.claim_amount,
            approved_amount: c.approved_amount,
            actual_recovery_amount: c.actual_recovery_amount,
            status: CLAIM_STATUS_LABELS[c.claim_status] || c.claim_status,
          })),
        };
    }
  }, [reportType, filteredData, dataset, pnl, mpFilter, startDate, endDate, mpMap, orderMap]);

  const searchedAndSortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? rows.filter((r) => Object.values(r).some((v) => String(v).toLowerCase().includes(q)))
      : [...rows];
    if (columns[0]) {
      const firstKey = String(columns[0].key);
      list.sort((a, b) => {
        const cmp = String(a[firstKey] ?? '').localeCompare(String(b[firstKey] ?? ''));
        return sortAsc ? cmp : -cmp;
      });
    }
    return list;
  }, [rows, search, columns, sortAsc]);

  const activeTitle = REPORT_OPTIONS.find((o) => o.value === reportType)?.label || 'Report';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Reports & GST Analytics
          </h1>
          <p className="text-sm text-slate-500">
            17 real-time accounting, GST, inventory, settlement, and return reports with CSV, Excel & Print exports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 no-print">
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportToCsv(reportType, searchedAndSortedRows, columns)}
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportToExcel(reportType, activeTitle, searchedAndSortedRows, columns)
            }
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      <Card className="no-print">
        <CardContent className="p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2">
            <Select value={reportType} onValueChange={(v) => setReportType(v as ReportType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REPORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />

          <Select value={mpFilter} onValueChange={setMpFilter}>
            <SelectTrigger>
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

          <div className="relative sm:col-span-2 lg:col-span-4">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Filter rows by SKU, order ID, category, or description..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button variant="outline" onClick={() => setSortAsc((s) => !s)}>
            Sort: {sortAsc ? 'Ascending' : 'Descending'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{activeTitle}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((col) => (
                  <TableHead key={col.header}>{col.header}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {searchedAndSortedRows.map((row, idx) => (
                <TableRow key={idx}>
                  {columns.map((col) => {
                    const keyStr = String(col.key);
                    const val = row[keyStr];
                    const isCurrency =
                      typeof val === 'number' &&
                      (col.header.includes('Sales') ||
                        col.header.includes('Profit') ||
                        col.header.includes('COGS') ||
                        col.header.includes('Cost') ||
                        col.header.includes('Value') ||
                        col.header.includes('Fees') ||
                        col.header.includes('GST') ||
                        col.header.includes('Amount') ||
                        col.header.includes('Payout') ||
                        col.header.includes('Received') ||
                        col.header.includes('Diff') ||
                        col.header.includes('Charges') ||
                        col.header.includes('Expenses') ||
                        col.header.includes('Total') ||
                        col.header.includes('Before') ||
                        col.header.includes('TDS') ||
                        col.header.includes('Recovery') ||
                        col.header.includes('Write-offs'));

                    return (
                      <TableCell key={col.header}>
                        {isCurrency ? formatINR(val) : String(val ?? '—')}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
              {searchedAndSortedRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={columns.length} className="text-center py-8 text-slate-500">
                    No records match the selected filters for this report.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

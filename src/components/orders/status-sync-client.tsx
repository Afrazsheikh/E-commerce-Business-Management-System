'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  RefreshCw,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { parseSpreadsheetRowsInBrowser } from '@/lib/orders/spreadsheet-browser';
import {
  parseOrderStatusRows,
  type ParsedStatusSyncRow,
  type SyncTargetStatus,
} from '@/lib/orders/status-csv-parser';
import {
  applyBulkStatusSyncAction,
  previewStatusSyncMatchesAction,
  type StatusSyncMatchInfo,
} from '@/lib/actions/status-sync';
import { ORDER_STATUS_LABELS } from '@/lib/accounting/constants';
import { KpiCard } from '@/components/shared/kpi-card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface SyncRowState extends ParsedStatusSyncRow {
  match?: StatusSyncMatchInfo;
  selected: boolean;
}

const SYNC_BATCH_SIZE = 25;

function getBadgeVariant(status: string) {
  if (status === 'delivered') return 'profit';
  if (status === 'rto' || status === 'customer_returned' || status === 'cancelled') return 'loss';
  if (status === 'shipped') return 'pending';
  return 'sales';
}

export function StatusSyncClient() {
  const router = useRouter();
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ batch: number; totalBatches: number } | null>(
    null
  );
  const [rows, setRows] = useState<SyncRowState[]>([]);
  const [filter, setFilter] = useState<'all' | 'update' | 'same' | 'unmatched'>('all');
  const [syncResult, setSyncResult] = useState<{
    updatedCount: number;
    returnCreatedCount: number;
    skippedCount: number;
    errors: string[];
  } | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParsing(true);
    setSyncResult(null);
    setFileName(file.name);

    try {
      const rawRows = await parseSpreadsheetRowsInBrowser(file);
      const parsed = parseOrderStatusRows(rawRows);
      if (parsed.length === 0) {
        toast.warning(
          'No matching Order ID + Status columns found. Export the standard Orders CSV / Excel sheet from Meesho, Flipkart, or Amazon.'
        );
        setRows([]);
        return;
      }

      const matchMap: Record<string, StatusSyncMatchInfo> = {};
      const orderIds = parsed.map((p) => p.marketplaceOrderId);
      for (let i = 0; i < orderIds.length; i += 400) {
        const res = await previewStatusSyncMatchesAction(orderIds.slice(i, i + 400));
        if (res.error) {
          toast.error(res.error);
          return;
        }
        Object.assign(matchMap, res.matches);
      }

      const mapped: SyncRowState[] = parsed.map((p) => {
        const match = matchMap[p.marketplaceOrderId.toUpperCase()];
        const needsUpdate = Boolean(match && match.currentStatus !== p.targetStatus);
        return {
          ...p,
          match,
          selected: needsUpdate,
        };
      });

      setRows(mapped);
      const updateReady = mapped.filter((r) => r.selected).length;
      toast.success(`Read ${mapped.length} status rows · ${updateReady} ready to update`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to parse report');
    } finally {
      setParsing(false);
    }
  }

  const stats = useMemo(() => {
    const total = rows.length;
    const matched = rows.filter((r) => Boolean(r.match)).length;
    const toUpdate = rows.filter((r) => r.match && r.selected).length;
    const alreadySame = rows.filter(
      (r) => r.match && r.match.currentStatus === r.targetStatus
    ).length;
    const unmatched = total - matched;
    return { total, matched, toUpdate, alreadySame, unmatched };
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter === 'update') return Boolean(r.match && r.match.currentStatus !== r.targetStatus);
      if (filter === 'same') return Boolean(r.match && r.match.currentStatus === r.targetStatus);
      if (filter === 'unmatched') return !r.match;
      return true;
    });
  }, [rows, filter]);

  function updateRowStatus(tempId: string, targetStatus: SyncTargetStatus) {
    setRows((prev) =>
      prev.map((r) =>
        r.tempId === tempId
          ? {
              ...r,
              targetStatus,
              selected: Boolean(r.match && r.match.currentStatus !== targetStatus),
            }
          : r
      )
    );
  }

  async function handleApplySync() {
    const toSync = rows.filter((r) => r.match && r.selected);
    if (toSync.length === 0) {
      toast.error('No orders selected to update');
      return;
    }

    const totalBatches = Math.ceil(toSync.length / SYNC_BATCH_SIZE);
    setApplying(true);
    let updatedTotal = 0;
    let returnTotal = 0;
    let skippedTotal = 0;
    const allErrors: string[] = [];

    for (let b = 0; b < totalBatches; b++) {
      setBatchProgress({ batch: b + 1, totalBatches });
      const slice = toSync.slice(b * SYNC_BATCH_SIZE, (b + 1) * SYNC_BATCH_SIZE);
      const res = await applyBulkStatusSyncAction({
        rows: slice.map((s) => ({
          order_id: s.match!.orderId,
          target_status: s.targetStatus,
          awb: s.awb,
          courier: s.courier,
          reverse_charge_cost: s.reverseChargeCost,
          raw_status: s.rawStatus,
        })),
      });

      if (res.error) {
        allErrors.push(`Batch ${b + 1}: ${res.error}`);
      } else {
        updatedTotal += res.updatedCount ?? 0;
        returnTotal += res.returnCreatedCount ?? 0;
        skippedTotal += res.skippedCount ?? 0;
        if (res.errors?.length) allErrors.push(...res.errors);
      }
    }

    setApplying(false);
    setBatchProgress(null);
    setSyncResult({
      updatedCount: updatedTotal,
      returnCreatedCount: returnTotal,
      skippedCount: skippedTotal,
      errors: allErrors,
    });

    setRows((prev) =>
      prev.map((r) =>
        r.match && r.selected
          ? {
              ...r,
              selected: false,
              match: { ...r.match, currentStatus: r.targetStatus },
            }
          : r
      )
    );

    toast.success(
      `Updated ${updatedTotal} order(s)${
        returnTotal > 0 ? ` · Logged ${returnTotal} return/RTO(s)` : ''
      }`
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <RefreshCw className="h-4 w-4 text-indigo-600" />
            Upload Meesho / Flipkart / Amazon Order Status CSV or Excel
          </CardTitle>
          <CardDescription>
            100% Free &amp; Unlimited. Export your Orders report from Meesho Supplier Panel (CSV/Excel) and drop it here — matching orders automatically update to Delivered, Shipped, RTO, or Customer Returned (with stock &amp; P&amp;L updated).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors cursor-pointer">
            {parsing ? (
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600 mb-2" />
            ) : (
              <FileSpreadsheet className="h-8 w-8 text-indigo-600 mb-2" />
            )}
            <span className="text-sm font-semibold text-slate-900">
              {parsing
                ? 'Reading order statuses from report...'
                : fileName
                  ? `Loaded: ${fileName} (Tap to upload another report)`
                  : 'Tap or select Orders Status CSV / Excel (.csv, .xlsx)'}
            </span>
            <span className="text-xs text-slate-500 mt-1">
              Auto-detects Sub Order No, Order Status / Reason for Credit Entry, AWB &amp; Courier
            </span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={handleFileSelect}
              disabled={parsing}
            />
          </label>
        </CardContent>
      </Card>

      {syncResult && (
        <Card className="border-emerald-200 bg-emerald-50/60">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Updated {syncResult.updatedCount} order(s)
                  {syncResult.returnCreatedCount > 0
                    ? ` · Logged ${syncResult.returnCreatedCount} Return/RTO(s) (Pending Inspection)`
                    : ''}
                  {syncResult.skippedCount > 0
                    ? ` · Skipped ${syncResult.skippedCount}`
                    : ''}
                </p>
                {syncResult.errors.length > 0 && (
                  <p className="text-xs text-red-700 mt-1">
                    {syncResult.errors.slice(0, 3).join(' | ')}
                  </p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/returns">Inspect Returns</Link>
              </Button>
              <Button asChild variant="success" size="sm">
                <Link href="/delivery-check">Delivery Check →</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {rows.length > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard title="Rows Parsed" value={String(stats.total)} tone="sales" />
            <KpiCard title="Updates Ready" value={String(stats.toUpdate)} tone="profit" />
            <KpiCard title="Already Up-to-Date" value={String(stats.alreadySame)} tone="pending" />
            <KpiCard
              title="Not in Database"
              value={String(stats.unmatched)}
              subtitle="Import label PDF first"
            />
          </div>

          <Card className="p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${stats.total})` },
                    {
                      id: 'update',
                      label: `Updates (${
                        rows.filter((r) => r.match && r.match.currentStatus !== r.targetStatus)
                          .length
                      })`,
                    },
                    { id: 'same', label: `Already Synced (${stats.alreadySame})` },
                    { id: 'unmatched', label: `Not Found (${stats.unmatched})` },
                  ] as const
                ).map((t) => (
                  <Button
                    key={t.id}
                    type="button"
                    size="sm"
                    variant={filter === t.id ? 'primary' : 'outline'}
                    onClick={() => setFilter(t.id)}
                  >
                    {t.label}
                  </Button>
                ))}
              </div>

              <Button
                variant="primary"
                disabled={applying || stats.toUpdate === 0}
                onClick={handleApplySync}
                className="w-full sm:w-auto"
              >
                {applying && <Loader2 className="h-4 w-4 animate-spin" />}
                Apply {stats.toUpdate} Status Update(s)
              </Button>
            </div>

            {applying && batchProgress && (
              <div className="flex items-center gap-2 text-xs text-indigo-700 bg-indigo-50 rounded-lg px-3 py-2">
                <Layers className="h-3.5 w-3.5" />
                <span>
                  Updating batch {batchProgress.batch} of {batchProgress.totalBatches}...
                </span>
              </div>
            )}
          </Card>

          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">Inc</TableHead>
                  <TableHead>Order ID</TableHead>
                  <TableHead>Current Status</TableHead>
                  <TableHead>New Status (From CSV)</TableHead>
                  <TableHead>Courier / AWB</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((r) => {
                  const isSame = r.match && r.match.currentStatus === r.targetStatus;
                  return (
                    <TableRow key={r.tempId} className={!r.match || isSame ? 'opacity-65' : ''}>
                      <TableCell>
                        <input
                          type="checkbox"
                          disabled={!r.match || Boolean(isSame)}
                          checked={r.selected}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.tempId === r.tempId ? { ...x, selected: e.target.checked } : x
                              )
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold text-slate-900">
                          {r.marketplaceOrderId}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {r.match
                            ? `${r.match.marketplaceName}${
                                r.match.customerName ? ` · ${r.match.customerName}` : ''
                              }`
                            : 'Order not imported yet'}
                        </p>
                      </TableCell>
                      <TableCell>
                        {r.match ? (
                          <Badge variant={getBadgeVariant(r.match.currentStatus)}>
                            {ORDER_STATUS_LABELS[r.match.currentStatus] || r.match.currentStatus}
                          </Badge>
                        ) : (
                          <Badge variant="outline">Missing</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <Select
                            disabled={!r.match}
                            value={r.targetStatus}
                            onValueChange={(v) => updateRowStatus(r.tempId, v as SyncTargetStatus)}
                          >
                            <SelectTrigger className="h-8 w-44 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="shipped">Shipped / In Transit</SelectItem>
                              <SelectItem value="delivered">Delivered</SelectItem>
                              <SelectItem value="rto">RTO</SelectItem>
                              <SelectItem value="customer_returned">Customer Returned</SelectItem>
                              <SelectItem value="cancelled">Cancelled</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">CSV: {r.rawStatus}</p>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {r.courier || '—'}
                        {r.awb && <span className="block font-mono text-[11px]">{r.awb}</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}

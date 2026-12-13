'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Landmark, Plus, Download, Loader2, Trash2 } from 'lucide-react';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { round2 } from '@/lib/accounting/gst';
import { createSettlementAction } from '@/lib/actions/finance';
import { deleteSettlementAction } from '@/lib/actions/delete';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { Marketplace, Order, OrderItem, Settlement } from '@/types/database';
import { KpiCard } from '@/components/shared/kpi-card';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface SettlementsClientProps {
  settlements: Settlement[];
  marketplaces: Marketplace[];
  unsettledOrders: Order[];
  orderItems: OrderItem[];
}

export function SettlementsClient({
  settlements,
  marketplaces,
  unsettledOrders,
  orderItems,
}: SettlementsClientProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Settlement | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteSettlementAction(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (res.error) toast.error(res.error);
    else {
      toast.success('Settlement deleted and linked orders reopened');
      router.refresh();
    }
  }

  const [mpId, setMpId] = useState(marketplaces[0]?.id || '');
  const [refCode, setRefCode] = useState('');
  const [setDate, setSetDate] = useState(new Date().toISOString().slice(0, 10));
  const [grossSales, setGrossSales] = useState('0');
  const [refunds, setRefunds] = useState('0');
  const [commission, setCommission] = useState('0');
  const [shipping, setShipping] = useState('0');
  const [otherFees, setOtherFees] = useState('0');
  const [gstOnFees, setGstOnFees] = useState('0');
  const [tds, setTds] = useState('0');
  const [tcs, setTcs] = useState('0');
  const [otherDed, setOtherDed] = useState('0');
  const [bankReceived, setBankReceived] = useState('0');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const mpMap = useMemo(() => new Map(marketplaces.map((m) => [m.id, m.name])), [marketplaces]);

  const totals = useMemo(() => {
    let expected = 0;
    let received = 0;
    let diff = 0;
    let taxDeducted = 0;
    for (const s of settlements) {
      expected += Number(s.net_payout || 0);
      received += Number(s.actual_bank_received || 0);
      diff += Number(s.difference || 0);
      taxDeducted += Number(s.tds_amount || 0) + Number(s.tcs_amount || 0);
    }
    return { expected, received, diff, taxDeducted };
  }, [settlements]);

  const expectedPayoutPreview = round2(
    Number(grossSales || 0) -
      Number(refunds || 0) -
      Number(commission || 0) -
      Number(shipping || 0) -
      Number(otherFees || 0) -
      Number(gstOnFees || 0) -
      Number(tds || 0) -
      Number(tcs || 0) -
      Number(otherDed || 0)
  );

  const ordersForSelectedMp = unsettledOrders.filter((o) => o.marketplace_id === mpId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await createSettlementAction({
      marketplace_id: mpId,
      settlement_reference: refCode,
      settlement_date: setDate,
      gross_sales: Number(grossSales),
      refunds: Number(refunds),
      commission: Number(commission),
      shipping_charges: Number(shipping),
      other_fees: Number(otherFees),
      gst_on_fees: Number(gstOnFees),
      tds_amount: Number(tds),
      tcs_amount: Number(tcs),
      other_deductions: Number(otherDed),
      actual_bank_received: Number(bankReceived),
      notes,
      linked_order_ids: selectedOrderIds,
    });
    setSaving(false);

    if (res.error) toast.error(res.error);
    else {
      toast.success('Marketplace settlement recorded');
      setOpen(false);
      setRefCode('');
      setSelectedOrderIds([]);
      router.refresh();
    }
  }

  const exportCols = [
    { header: 'Settlement #', key: 'settlement_number' as const, width: 18 },
    {
      header: 'Marketplace',
      key: (s: Settlement) => mpMap.get(s.marketplace_id) || '',
      width: 14,
    },
    { header: 'Reference', key: 'settlement_reference' as const, width: 20 },
    { header: 'Date', key: 'settlement_date' as const, width: 14 },
    { header: 'Gross Sales', key: 'gross_sales' as const, width: 14 },
    { header: 'Refunds', key: 'refunds' as const, width: 12 },
    { header: 'TDS', key: 'tds_amount' as const, width: 12 },
    { header: 'TCS', key: 'tcs_amount' as const, width: 12 },
    { header: 'Expected Payout', key: 'net_payout' as const, width: 16 },
    { header: 'Bank Received', key: 'actual_bank_received' as const, width: 16 },
    { header: 'Difference', key: 'difference' as const, width: 14 },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard title="Expected Payout" value={formatINR(totals.expected)} tone="sales" />
        <KpiCard title="Bank Received" value={formatINR(totals.received)} tone="profit" />
        <KpiCard
          title="Reconciliation Diff"
          value={formatINR(totals.diff)}
          tone={totals.diff === 0 ? 'default' : totals.diff > 0 ? 'profit' : 'loss'}
        />
        <KpiCard title="TDS + TCS Deducted" value={formatINR(totals.taxDeducted)} tone="pending" />
        <KpiCard title="Unsettled Orders" value={String(unsettledOrders.length)} tone="pending" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportToCsv('settlements-report', settlements, exportCols)}
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportToExcel('settlements-report', 'Settlements', settlements, exportCols)
            }
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>
        </div>

        <Button variant="primary" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Record Settlement
        </Button>
      </div>

      <Tabs defaultValue="history">
        <TabsList>
          <TabsTrigger value="history">Payout History ({settlements.length})</TabsTrigger>
          <TabsTrigger value="unsettled">Unsettled Orders ({unsettledOrders.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="history">
          {settlements.length === 0 ? (
            <EmptyState
              icon={<Landmark className="h-6 w-6" />}
              title="No marketplace settlements recorded"
              description="Enter bank payout details from Meesho, Flipkart or Amazon to reconcile expected vs actual bank receipts."
              actionLabel="Record First Settlement"
              onAction={() => setOpen(true)}
            />
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="space-y-3 md:hidden">
                {settlements.map((s) => (
                  <Card key={s.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-semibold text-slate-900 truncate">
                          {s.settlement_reference}
                        </p>
                        <p className="text-xs text-slate-500">
                          {mpMap.get(s.marketplace_id) || '—'} · {formatDateIN(s.settlement_date)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          s.difference === 0
                            ? 'profit'
                            : s.difference < 0
                              ? 'loss'
                              : 'sales'
                        }
                      >
                        Diff: {formatINR(s.difference)}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs border-t border-slate-100 pt-2">
                      <div>
                        <span className="text-slate-400 block">Expected</span>
                        <span className="font-medium">{formatINR(s.net_payout)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Bank Received</span>
                        <span className="font-semibold text-emerald-600">
                          {formatINR(s.actual_bank_received)}
                        </span>
                      </div>
                    </div>
                    <div className="flex justify-end border-t border-slate-100 pt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDeleteTarget(s)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        Delete
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>

              <Card className="hidden md:block">
                <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Settlement # / Ref</TableHead>
                    <TableHead>Marketplace</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Gross Sales</TableHead>
                    <TableHead className="text-right">TDS + TCS</TableHead>
                    <TableHead className="text-right">Expected</TableHead>
                    <TableHead className="text-right">Bank Received</TableHead>
                    <TableHead className="text-right">Difference</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {settlements.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <p className="font-mono text-xs font-semibold">{s.settlement_reference}</p>
                        <p className="text-[11px] text-slate-500">{s.settlement_number}</p>
                      </TableCell>
                      <TableCell className="font-medium">
                        {mpMap.get(s.marketplace_id) || '—'}
                      </TableCell>
                      <TableCell className="text-xs">{formatDateIN(s.settlement_date)}</TableCell>
                      <TableCell className="text-right">{formatINR(s.gross_sales)}</TableCell>
                      <TableCell className="text-right text-xs">
                        {formatINR(Number(s.tds_amount) + Number(s.tcs_amount))}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {formatINR(s.net_payout)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-emerald-600">
                        {formatINR(s.actual_bank_received)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={
                            s.difference === 0
                              ? 'profit'
                              : s.difference < 0
                                ? 'loss'
                                : 'sales'
                          }
                        >
                          {formatINR(s.difference)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(s)}
                          aria-label="Delete settlement"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="unsettled">
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order Ref</TableHead>
                  <TableHead>Marketplace</TableHead>
                  <TableHead>Order Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Expected Settlement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unsettledOrders.map((o) => {
                  const est = orderItems
                    .filter((oi) => oi.order_id === o.id)
                    .reduce((sum, oi) => sum + Number(oi.settlement_amount || 0), 0);
                  return (
                    <TableRow key={o.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {o.marketplace_order_id}
                      </TableCell>
                      <TableCell>{o.marketplace_name}</TableCell>
                      <TableCell className="text-xs">{formatDateIN(o.order_date)}</TableCell>
                      <TableCell>
                        <Badge variant="pending">{o.order_status}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-semibold text-blue-600">
                        {formatINR(est)}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {unsettledOrders.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-slate-500">
                      All delivered orders are settled!
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Record Marketplace Settlement</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>Marketplace</Label>
                <Select value={mpId} onValueChange={setMpId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {marketplaces.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>UTR / Settlement Ref *</Label>
                <Input
                  required
                  placeholder="e.g. NEFT-FK-9021"
                  value={refCode}
                  onChange={(e) => setRefCode(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Settlement Date *</Label>
                <Input
                  type="date"
                  required
                  value={setDate}
                  onChange={(e) => setSetDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="space-y-1">
                <Label>Gross Sales (₹)</Label>
                <Input type="number" step="0.01" value={grossSales} onChange={(e) => setGrossSales(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Refunds (₹)</Label>
                <Input type="number" step="0.01" value={refunds} onChange={(e) => setRefunds(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Commission (₹)</Label>
                <Input type="number" step="0.01" value={commission} onChange={(e) => setCommission(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Shipping (₹)</Label>
                <Input type="number" step="0.01" value={shipping} onChange={(e) => setShipping(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Other Fees (₹)</Label>
                <Input type="number" step="0.01" value={otherFees} onChange={(e) => setOtherFees(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Fee GST (₹)</Label>
                <Input type="number" step="0.01" value={gstOnFees} onChange={(e) => setGstOnFees(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>TDS (₹)</Label>
                <Input type="number" step="0.01" value={tds} onChange={(e) => setTds(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>TCS (₹)</Label>
                <Input type="number" step="0.01" value={tcs} onChange={(e) => setTcs(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Other Ded. (₹)</Label>
                <Input type="number" step="0.01" value={otherDed} onChange={(e) => setOtherDed(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Bank Recv. (₹) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  value={bankReceived}
                  onChange={(e) => setBankReceived(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex flex-wrap justify-between text-xs">
              <span>
                Expected Net Payout: <strong>{formatINR(expectedPayoutPreview)}</strong>
              </span>
              <span>
                Bank Received: <strong>{formatINR(bankReceived)}</strong>
              </span>
              <span>
                Difference:{' '}
                <strong>{formatINR(Number(bankReceived || 0) - expectedPayoutPreview)}</strong>
              </span>
            </div>

            {ordersForSelectedMp.length > 0 && (
              <div className="space-y-1.5">
                <Label>Link Unsettled Orders (marks orders as Settled)</Label>
                <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                  {ordersForSelectedMp.map((ord) => {
                    const checked = selectedOrderIds.includes(ord.id);
                    return (
                      <label
                        key={ord.id}
                        className="flex items-center gap-2 text-xs cursor-pointer hover:bg-slate-50 p-1 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedOrderIds((p) => [...p, ord.id]);
                            else setSelectedOrderIds((p) => p.filter((x) => x !== ord.id));
                          }}
                        />
                        <span className="font-mono font-medium">{ord.marketplace_order_id}</span>
                        <span className="text-slate-500">({formatDateIN(ord.order_date)})</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Settlement
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Settlement?"
        description={`Delete settlement ${deleteTarget?.settlement_number}? Any linked orders will return to Unsettled status so they can be reconciled again.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}

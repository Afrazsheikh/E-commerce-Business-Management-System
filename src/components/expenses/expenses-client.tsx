'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Search, ReceiptIndianRupee, Download, Trash2, Edit2, Loader2 } from 'lucide-react';
import { EXPENSE_CATEGORY_LABELS, GST_RATES } from '@/lib/accounting/constants';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { computeGstFromTaxable } from '@/lib/accounting/gst';
import { saveExpenseAction } from '@/lib/actions/finance';
import { deleteExpenseAction } from '@/lib/actions/delete';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { Expense, ExpenseCategory, Marketplace } from '@/types/database';
import { KpiCard } from '@/components/shared/kpi-card';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface ExpensesClientProps {
  expenses: Expense[];
  marketplaces: Marketplace[];
}

export function ExpensesClient({ expenses, marketplaces }: ExpensesClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [mpFilter, setMpFilter] = useState('all');

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<ExpenseCategory>('packaging');
  const [description, setDescription] = useState('');
  const [mpId, setMpId] = useState<string>('none');
  const [amountBeforeGst, setAmountBeforeGst] = useState('0');
  const [gstRate, setGstRate] = useState('18');
  const [isInterstate, setIsInterstate] = useState(false);
  const [itcEligible, setItcEligible] = useState(true);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'draft' | 'pending' | 'paid' | 'cancelled'>('paid');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  const mpMap = useMemo(() => new Map(marketplaces.map((m) => [m.id, m.name])), [marketplaces]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (mpFilter !== 'all' && e.marketplace_id !== mpFilter) return false;
      if (q) {
        return (
          e.description.toLowerCase().includes(q) ||
          e.expense_number.toLowerCase().includes(q) ||
          (e.invoice_number || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [expenses, search, catFilter, mpFilter]);

  const kpis = useMemo(() => {
    let operatingCost = 0;
    let itcGst = 0;
    let adsCost = 0;
    for (const e of filtered) {
      if (e.payment_status === 'draft' || e.payment_status === 'cancelled') continue;
      if (e.category === 'product_purchase') continue;
      const cost = e.itc_eligible ? Number(e.amount_before_gst) : Number(e.total_amount);
      operatingCost += cost;
      if (e.itc_eligible) itcGst += Number(e.gst_amount);
      if (e.category === 'advertising') adsCost += cost;
    }
    return { operatingCost, itcGst, adsCost };
  }, [filtered]);

  function openNewDialog() {
    setEditingId(undefined);
    setExpDate(new Date().toISOString().slice(0, 10));
    setCategory('packaging');
    setDescription('');
    setMpId('none');
    setAmountBeforeGst('0');
    setGstRate('18');
    setIsInterstate(false);
    setItcEligible(true);
    setInvoiceNumber('');
    setPaymentStatus('paid');
    setNotes('');
    setOpen(true);
  }

  function openEditDialog(e: Expense) {
    setEditingId(e.id);
    setExpDate(e.expense_date);
    setCategory(e.category);
    setDescription(e.description);
    setMpId(e.marketplace_id || 'none');
    setAmountBeforeGst(String(e.amount_before_gst));
    setGstRate(String(e.gst_rate));
    setIsInterstate(Number(e.igst_amount) > 0);
    setItcEligible(e.itc_eligible);
    setInvoiceNumber(e.invoice_number || '');
    setPaymentStatus(e.payment_status);
    setNotes(e.notes || '');
    setOpen(true);
  }

  const gstPreview = computeGstFromTaxable(
    Number(amountBeforeGst || 0),
    Number(gstRate || 0),
    isInterstate
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await saveExpenseAction({
      id: editingId,
      expense_date: expDate,
      category,
      description,
      marketplace_id: mpId === 'none' ? null : mpId,
      amount_before_gst: Number(amountBeforeGst),
      gst_rate: Number(gstRate),
      is_interstate: isInterstate,
      itc_eligible: itcEligible,
      invoice_number: invoiceNumber,
      payment_status: paymentStatus,
      notes,
    });
    setSaving(false);

    if (res.error) toast.error(res.error);
    else {
      toast.success(editingId ? 'Expense updated' : 'Expense recorded');
      setOpen(false);
      router.refresh();
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteExpenseAction(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (res.error) toast.error(res.error);
    else {
      toast.success('Expense deleted');
      router.refresh();
    }
  }

  const exportCols = [
    { header: 'Expense #', key: 'expense_number' as const, width: 18 },
    { header: 'Date', key: 'expense_date' as const, width: 14 },
    {
      header: 'Category',
      key: (e: Expense) => EXPENSE_CATEGORY_LABELS[e.category] || e.category,
      width: 20,
    },
    { header: 'Description', key: 'description' as const, width: 28 },
    { header: 'Before GST', key: 'amount_before_gst' as const, width: 14 },
    { header: 'GST Amount', key: 'gst_amount' as const, width: 12 },
    { header: 'Total', key: 'total_amount' as const, width: 14 },
    { header: 'ITC Eligible', key: (e: Expense) => (e.itc_eligible ? 'Yes' : 'No'), width: 12 },
    { header: 'Status', key: 'payment_status' as const, width: 12 },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Operating P&L Expenses"
          value={formatINR(kpis.operatingCost)}
          subtitle="Excludes product purchases & recoverable ITC"
          tone="loss"
        />
        <KpiCard title="Advertising Spend" value={formatINR(kpis.adsCost)} tone="pending" />
        <KpiCard title="Eligible Input GST (ITC)" value={formatINR(kpis.itcGst)} tone="profit" />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="flex flex-1 flex-col sm:flex-row gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search expense, invoice #..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select value={catFilter} onValueChange={setCatFilter}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={mpFilter} onValueChange={setMpFilter}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Marketplace" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Marketplaces</SelectItem>
                {marketplaces.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToCsv('expenses-report', filtered, exportCols)}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToExcel('expenses-report', 'Expenses', filtered, exportCols)}
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>
            <Button variant="primary" size="sm" onClick={openNewDialog}>
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          </div>
        </CardContent>
      </Card>

      {expenses.length === 0 ? (
        <EmptyState
          icon={<ReceiptIndianRupee className="h-6 w-6" />}
          title="No business expenses recorded"
          description="Track packaging, ads, warehouse rent, labour, software, and shipping charges with Indian GST & ITC support."
          actionLabel="Add First Expense"
          onAction={openNewDialog}
        />
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {filtered.map((e) => (
              <Card key={e.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{e.description}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateIN(e.expense_date)} · {EXPENSE_CATEGORY_LABELS[e.category] || e.category}
                    </p>
                  </div>
                  <Badge
                    variant={
                      e.payment_status === 'paid'
                        ? 'profit'
                        : e.payment_status === 'cancelled'
                          ? 'loss'
                          : 'pending'
                    }
                  >
                    {e.payment_status}
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-xs border-t border-slate-100 pt-2">
                  <span>
                    Total: <strong className="text-slate-900">{formatINR(e.total_amount)}</strong>
                  </span>
                  <span className="text-slate-500">
                    GST: {formatINR(e.gst_amount)} {e.itc_eligible ? '(ITC)' : ''}
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => openEditDialog(e)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDeleteTarget(e)}
                    aria-label="Delete expense"
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          <Card className="hidden md:block">
            <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Expense # / Date</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Marketplace</TableHead>
                <TableHead className="text-right">Before GST</TableHead>
                <TableHead className="text-right">GST</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>
                    <p className="font-mono text-xs font-semibold">{e.expense_number}</p>
                    <p className="text-xs text-slate-500">{formatDateIN(e.expense_date)}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {EXPENSE_CATEGORY_LABELS[e.category] || e.category}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-[240px]">
                    <p className="font-medium text-slate-900 truncate">{e.description}</p>
                    {e.invoice_number && (
                      <p className="text-[11px] text-slate-500">Inv: {e.invoice_number}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    {e.marketplace_id ? mpMap.get(e.marketplace_id) : 'General'}
                  </TableCell>
                  <TableCell className="text-right">{formatINR(e.amount_before_gst)}</TableCell>
                  <TableCell className="text-right text-xs">
                    {formatINR(e.gst_amount)}
                    {e.itc_eligible && (
                      <span className="block text-[10px] text-emerald-600">ITC</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-semibold">
                    {formatINR(e.total_amount)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        e.payment_status === 'paid'
                          ? 'profit'
                          : e.payment_status === 'cancelled'
                            ? 'loss'
                            : 'pending'
                      }
                    >
                      {e.payment_status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button variant="ghost" size="sm" onClick={() => openEditDialog(e)}>
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(e)}
                      aria-label="Delete expense"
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit Expense' : 'Add Business Expense'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Date *</Label>
                <Input
                  type="date"
                  required
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Category *</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as ExpenseCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {category === 'product_purchase' && (
              <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-amber-800">
                Note: Product purchases are tracked as inventory assets and recognized in P&L via COGS when units are sold (never double-counted).
              </p>
            )}

            <div className="space-y-1">
              <Label>Description *</Label>
              <Input
                required
                placeholder="e.g. Corrugated shipping boxes"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Marketplace (Optional)</Label>
                <Select value={mpId} onValueChange={setMpId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">General / Business-wide</SelectItem>
                    {marketplaces.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Payment Status</Label>
                <Select
                  value={paymentStatus}
                  onValueChange={(v) =>
                    setPaymentStatus(v as 'draft' | 'pending' | 'paid' | 'cancelled')
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>Before GST (₹) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={amountBeforeGst}
                  onChange={(e) => setAmountBeforeGst(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>GST Rate (%)</Label>
                <Select value={gstRate} onValueChange={setGstRate}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GST_RATES.map((r) => (
                      <SelectItem key={r} value={String(r)}>
                        {r}%
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Invoice #</Label>
                <Input
                  placeholder="Optional"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                <span className="text-xs font-medium text-slate-700">
                  Inter-state Invoice (IGST)
                </span>
                <Switch checked={isInterstate} onCheckedChange={setIsInterstate} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                <span className="text-xs font-medium text-slate-700">
                  ITC Eligible (GST recoverable, excluded from P&L cost)
                </span>
                <Switch checked={itcEligible} onCheckedChange={setItcEligible} />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 p-3 text-xs flex justify-between">
              <span>GST: {formatINR(gstPreview.totalGst)}</span>
              <span className="font-bold">Total: {formatINR(gstPreview.grossAmount)}</span>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Expense
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Expense?"
        description={`Delete expense ${deleteTarget?.expense_number} (${deleteTarget?.description})? Any associated accounting entries will also be removed.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}

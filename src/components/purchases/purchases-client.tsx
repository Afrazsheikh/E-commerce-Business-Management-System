'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, CheckCircle2, ShoppingBag, Loader2, Download, Trash2 } from 'lucide-react';
import {
  createPurchaseAction,
  receivePurchaseAction,
  updatePurchasePaymentAction,
} from '@/lib/actions/purchases';
import { deletePurchaseAction } from '@/lib/actions/delete';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { computeGstFromTaxable } from '@/lib/accounting/gst';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { Product, StockPurchase, StockPurchaseItem, Warehouse } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/shared/empty-state';

interface PurchasesClientProps {
  purchases: StockPurchase[];
  purchaseItems: StockPurchaseItem[];
  products: Product[];
  warehouses: Warehouse[];
}

export function PurchasesClient({
  purchases,
  purchaseItems,
  products,
  warehouses,
}: PurchasesClientProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StockPurchase | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [supplierName, setSupplierName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [warehouseId] = useState(warehouses[0]?.id || '');
  const [isInterstate, setIsInterstate] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'partial' | 'paid'>('paid');
  const [markReceived, setMarkReceived] = useState(true);
  const [itcEligible, setItcEligible] = useState(true);
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [qty, setQty] = useState('10');
  const [unitCost, setUnitCost] = useState(String(products[0]?.purchase_cost ?? 0));
  const [gstRate, setGstRate] = useState(String(products[0]?.gst_rate ?? 18));

  const selectedProduct = products.find((p) => p.id === productId);
  const previewGst = computeGstFromTaxable(
    Number(qty || 0) * Number(unitCost || 0),
    Number(gstRate || 0),
    isInterstate
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) {
      toast.error('Please select a SKU');
      return;
    }
    setSaving(true);
    const res = await createPurchaseAction({
      supplier_name: supplierName,
      invoice_number: invoiceNumber,
      purchase_date: purchaseDate,
      warehouse_id: warehouseId,
      supplier_state_code: '',
      is_interstate: isInterstate,
      payment_status: paymentStatus,
      mark_received_immediately: markReceived,
      itc_eligible: itcEligible,
      notes: '',
      items: [
        {
          product_id: selectedProduct.id,
          sku: selectedProduct.sku,
          quantity: Number(qty),
          unit_cost: Number(unitCost),
          gst_rate: Number(gstRate),
        },
      ],
    });
    setSaving(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success(
      markReceived ? 'Purchase saved & inventory increased' : 'Purchase order created (unreceived)'
    );
    setOpen(false);
    setSupplierName('');
    setInvoiceNumber('');
    router.refresh();
  }

  async function handleReceive(purchaseId: string) {
    const res = await receivePurchaseAction(purchaseId);
    if (res.error) toast.error(res.error);
    else {
      toast.success('Purchase marked Received and inventory ledger updated');
      router.refresh();
    }
  }

  async function handleTogglePaid(purchaseId: string) {
    const res = await updatePurchasePaymentAction(purchaseId, 'paid');
    if (res.error) toast.error(res.error);
    else {
      toast.success('Payment marked Paid');
      router.refresh();
    }
  }

  async function handleDeletePurchase() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deletePurchaseAction(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (res.error) toast.error(res.error);
    else {
      toast.success(`Deleted purchase ${deleteTarget.purchase_number}`);
      router.refresh();
    }
  }

  const exportCols = [
    { header: 'Purchase #', key: 'purchase_number' as const, width: 18 },
    { header: 'Date', key: 'purchase_date' as const, width: 14 },
    { header: 'Supplier', key: 'supplier_name' as const, width: 24 },
    { header: 'Invoice #', key: 'invoice_number' as const, width: 16 },
    { header: 'Taxable (INR)', key: 'subtotal_taxable' as const, width: 14 },
    { header: 'CGST', key: 'cgst_amount' as const, width: 12 },
    { header: 'SGST', key: 'sgst_amount' as const, width: 12 },
    { header: 'IGST', key: 'igst_amount' as const, width: 12 },
    { header: 'Total (INR)', key: 'total_amount' as const, width: 14 },
    { header: 'Receipt Status', key: 'receipt_status' as const, width: 14 },
    { header: 'Payment', key: 'payment_status' as const, width: 12 },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportToCsv('purchases-report', purchases, exportCols)}
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportToExcel('purchases-report', 'Purchases', purchases, exportCols)}
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>
        </div>

        <Button
          variant="primary"
          onClick={() => setOpen(true)}
          disabled={products.length === 0}
        >
          <Plus className="h-4 w-4" />
          Record Stock Purchase
        </Button>
      </div>

      {purchases.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" />}
          title="No stock purchases recorded"
          description="Record supplier invoices here. Inventory increases only when a purchase is marked as received."
          actionLabel={products.length > 0 ? 'Add First Purchase' : 'Create Product First'}
          actionHref={products.length > 0 ? undefined : '/products/new'}
          onAction={products.length > 0 ? () => setOpen(true) : undefined}
        />
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {purchases.map((p) => {
              const items = purchaseItems.filter((pi) => pi.purchase_id === p.id);
              return (
                <Card key={p.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{p.supplier_name}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {p.purchase_number} · {formatDateIN(p.purchase_date)}
                      </p>
                    </div>
                    <Badge variant={p.receipt_status === 'received' ? 'profit' : 'pending'}>
                      {p.receipt_status}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-600 font-mono">
                    {items.map((it) => `${it.sku} × ${it.quantity}`).join(', ')}
                  </div>
                  <div className="flex items-center justify-between text-xs border-t border-slate-100 pt-2">
                    <span className="font-bold text-slate-900">{formatINR(p.total_amount)}</span>
                    <Badge variant={p.payment_status === 'paid' ? 'profit' : 'pending'}>
                      {p.payment_status}
                    </Badge>
                  </div>
                  <div className="flex gap-2 pt-1">
                    {p.receipt_status === 'ordered' && (
                      <Button
                        variant="success"
                        size="sm"
                        className="flex-1"
                        onClick={() => handleReceive(p.id)}
                      >
                        Receive Stock
                      </Button>
                    )}
                    {p.payment_status !== 'paid' && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => handleTogglePaid(p.id)}
                      >
                        Mark Paid
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDeleteTarget(p)}
                      title="Delete Purchase"
                    >
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Purchase # / Date</TableHead>
                <TableHead>Supplier / Invoice</TableHead>
                <TableHead>SKUs</TableHead>
                <TableHead className="text-right">Taxable</TableHead>
                <TableHead className="text-right">GST</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Receipt</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchases.map((p) => {
                const items = purchaseItems.filter((pi) => pi.purchase_id === p.id);
                const gstTotal =
                  Number(p.cgst_amount) + Number(p.sgst_amount) + Number(p.igst_amount);

                return (
                  <TableRow key={p.id}>
                    <TableCell>
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {p.purchase_number}
                      </p>
                      <p className="text-xs text-slate-500">{formatDateIN(p.purchase_date)}</p>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium text-slate-900">{p.supplier_name}</p>
                      <p className="text-xs text-slate-500">{p.invoice_number || 'No Invoice #'}</p>
                    </TableCell>
                    <TableCell className="text-xs">
                      {items.map((it) => (
                        <div key={it.id} className="font-mono">
                          {it.sku} × {it.quantity}
                        </div>
                      ))}
                    </TableCell>
                    <TableCell className="text-right">{formatINR(p.subtotal_taxable)}</TableCell>
                    <TableCell className="text-right text-xs">
                      {formatINR(gstTotal)}
                      {p.itc_eligible && (
                        <span className="block text-[10px] text-emerald-600">ITC</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatINR(p.total_amount)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.receipt_status === 'received' ? 'profit' : 'pending'}>
                        {p.receipt_status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.payment_status === 'paid' ? 'profit' : 'pending'}>
                        {p.payment_status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {p.receipt_status === 'ordered' && (
                        <Button
                          variant="success"
                          size="sm"
                          onClick={() => handleReceive(p.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Receive
                        </Button>
                      )}
                      {p.payment_status !== 'paid' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleTogglePaid(p.id)}
                        >
                          Mark Paid
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(p)}
                        title="Delete Purchase"
                      >
                        <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Record Stock Purchase</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Supplier Name *</Label>
                <Input
                  required
                  placeholder="e.g. Surat Textile Hub"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Invoice Number</Label>
                <Input
                  placeholder="e.g. INV-2026-089"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Purchase Date *</Label>
                <Input
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Status</Label>
                <Select
                  value={paymentStatus}
                  onValueChange={(v) => setPaymentStatus(v as 'pending' | 'partial' | 'paid')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="partial">Partial</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-3">
              <div className="space-y-1.5">
                <Label>Product SKU *</Label>
                <Select
                  value={productId}
                  onValueChange={(val) => {
                    setProductId(val);
                    const p = products.find((x) => x.id === val);
                    if (p) {
                      setUnitCost(String(p.purchase_cost));
                      setGstRate(String(p.gst_rate));
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.sku} — {p.product_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label>Quantity *</Label>
                  <Input
                    type="number"
                    min="1"
                    required
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Unit Cost (₹) *</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>GST Rate (%)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={gstRate}
                    onChange={(e) => setGstRate(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-slate-600 pt-1">
                <span>Taxable: {formatINR(previewGst.taxableValue)}</span>
                {isInterstate ? (
                  <span>IGST: {formatINR(previewGst.igst)}</span>
                ) : (
                  <span>
                    CGST: {formatINR(previewGst.cgst)} + SGST: {formatINR(previewGst.sgst)}
                  </span>
                )}
                <span className="font-semibold text-slate-900">
                  Total: {formatINR(previewGst.grossAmount)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                <span className="text-xs font-medium text-slate-700">
                  Inter-state Supplier (IGST instead of CGST+SGST)
                </span>
                <Switch checked={isInterstate} onCheckedChange={setIsInterstate} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                <span className="text-xs font-medium text-slate-700">
                  Eligible for GST Input Tax Credit (ITC)
                </span>
                <Switch checked={itcEligible} onCheckedChange={setItcEligible} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                <div>
                  <span className="text-xs font-medium text-slate-700">
                    Mark Stock as Received Immediately
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Uncheck if stock is still in transit from supplier.
                  </p>
                </div>
                <Switch checked={markReceived} onCheckedChange={setMarkReceived} />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Purchase
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Stock Purchase?"
        description={`Delete purchase ${deleteTarget?.purchase_number}? Any stock added from this purchase will also be removed from the inventory ledger.`}
        confirmLabel="Delete Purchase"
        loading={deleting}
        onConfirm={handleDeletePurchase}
      />
    </div>
  );
}

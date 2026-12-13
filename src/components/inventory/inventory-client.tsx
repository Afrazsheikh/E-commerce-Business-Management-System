'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Boxes,
  Search,
  SlidersHorizontal,
  Download,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { createInventoryAdjustmentAction } from '@/lib/actions/inventory';
import { formatINR } from '@/lib/accounting/format';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { InventorySummary, Warehouse } from '@/types/database';
import { KpiCard } from '@/components/shared/kpi-card';
import { EmptyState } from '@/components/shared/empty-state';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

interface InventoryClientProps {
  items: InventorySummary[];
  warehouses: Warehouse[];
}

export function InventoryClient({ items, warehouses }: InventoryClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'all' | 'low_stock' | 'damaged'>('all');

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjProductId, setAdjProductId] = useState(items[0]?.product_id || '');
  const [adjWarehouseId, setAdjWarehouseId] = useState(warehouses[0]?.id || '');
  const [adjType, setAdjType] = useState<
    'stock_adjustment' | 'damaged_stock' | 'missing_stock' | 'stock_write_off'
  >('stock_adjustment');
  const [adjBucket, setAdjBucket] = useState<'sellable' | 'damaged' | 'missing'>('sellable');
  const [adjQty, setAdjQty] = useState('0');
  const [adjReason, setAdjReason] = useState('');
  const [adjNotes, setAdjNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const totals = useMemo(() => {
    let sellableVal = 0;
    let damagedVal = 0;
    let sellableUnits = 0;
    let damagedUnits = 0;
    let lowStockCount = 0;

    for (const it of items) {
      sellableVal += Number(it.sellable_value || 0);
      damagedVal += Number(it.damaged_value || 0);
      sellableUnits += Number(it.sellable_qty || 0);
      damagedUnits += Number(it.damaged_qty || 0);
      if (it.sellable_qty <= it.minimum_stock_alert) lowStockCount += 1;
    }

    return { sellableVal, damagedVal, sellableUnits, damagedUnits, lowStockCount };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (viewMode === 'low_stock' && it.sellable_qty > it.minimum_stock_alert) return false;
      if (viewMode === 'damaged' && it.damaged_qty <= 0) return false;
      if (q) {
        return (
          it.sku.toLowerCase().includes(q) ||
          it.product_name.toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, search, viewMode]);

  async function handleAdjustmentSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await createInventoryAdjustmentAction({
      product_id: adjProductId,
      warehouse_id: adjWarehouseId,
      movement_type: adjType,
      bucket: adjBucket,
      quantity_delta: Number(adjQty),
      reason: adjReason,
      notes: adjNotes,
    });
    setSaving(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success('Inventory movement recorded');
    setAdjOpen(false);
    setAdjQty('0');
    setAdjReason('');
    setAdjNotes('');
    router.refresh();
  }

  const exportCols = [
    { header: 'SKU', key: 'sku' as const, width: 18 },
    { header: 'Product Name', key: 'product_name' as const, width: 28 },
    { header: 'Sellable Qty', key: 'sellable_qty' as const, width: 14 },
    { header: 'Reserved Qty', key: 'reserved_qty' as const, width: 14 },
    { header: 'Available Qty', key: 'available_qty' as const, width: 14 },
    { header: 'Damaged Qty', key: 'damaged_qty' as const, width: 14 },
    { header: 'Missing Qty', key: 'missing_qty' as const, width: 14 },
    { header: 'Avg Cost (INR)', key: 'average_cost' as const, width: 16 },
    { header: 'Sellable Value (INR)', key: 'sellable_value' as const, width: 18 },
    { header: 'Damaged Value (INR)', key: 'damaged_value' as const, width: 18 },
  ];

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Boxes className="h-6 w-6" />}
        title="No SKUs in inventory"
        description="Add products first or record a supplier purchase to start tracking inventory movements."
        actionLabel="Add Product"
        actionHref="/products/new"
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard title="Sellable Value" value={formatINR(totals.sellableVal)} tone="profit" />
        <KpiCard title="Sellable Units" value={String(totals.sellableUnits)} tone="sales" />
        <KpiCard title="Damaged Units" value={String(totals.damagedUnits)} tone="loss" />
        <KpiCard title="Damaged Value" value={formatINR(totals.damagedVal)} tone="loss" />
        <KpiCard title="Low Stock SKUs" value={String(totals.lowStockCount)} tone="pending" />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="flex flex-1 flex-col sm:flex-row gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search SKU or Product..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select
              value={viewMode}
              onValueChange={(v) => setViewMode(v as 'all' | 'low_stock' | 'damaged')}
            >
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All SKUs</SelectItem>
                <SelectItem value="low_stock">Low Stock Alerts</SelectItem>
                <SelectItem value="damaged">Damaged Stock Only</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToCsv('inventory-valuation', filtered, exportCols)}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportToExcel('inventory-valuation', 'Inventory Valuation', filtered, exportCols)
              }
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setAdjProductId(items[0]?.product_id || '');
                setAdjWarehouseId(warehouses[0]?.id || '');
                setAdjOpen(true);
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Stock Adjustment
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {filtered.map((it) => {
          const isLow = it.sellable_qty <= it.minimum_stock_alert;
          return (
            <Card key={it.product_id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{it.product_name}</p>
                  <span className="font-mono text-xs text-slate-500">{it.sku}</span>
                </div>
                {isLow ? (
                  <Badge variant="pending" className="gap-1 shrink-0">
                    <AlertTriangle className="h-3 w-3" />
                    Low ({it.minimum_stock_alert})
                  </Badge>
                ) : (
                  <Badge variant="profit" className="shrink-0">Healthy</Badge>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs border-t border-slate-100 pt-2">
                <div>
                  <span className="text-slate-400 block">Sellable / Avail</span>
                  <span className="font-semibold text-emerald-700">
                    {it.sellable_qty} / {it.available_qty}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Damaged / Miss</span>
                  <span className="font-semibold text-red-600">
                    {it.damaged_qty} / {it.missing_qty}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Value</span>
                  <span className="font-semibold text-slate-900">{formatINR(it.sellable_value)}</span>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU / Product</TableHead>
              <TableHead className="text-right">Sellable</TableHead>
              <TableHead className="text-right">Reserved</TableHead>
              <TableHead className="text-right">Available</TableHead>
              <TableHead className="text-right">Damaged</TableHead>
              <TableHead className="text-right">Missing</TableHead>
              <TableHead className="text-right">Avg Cost</TableHead>
              <TableHead className="text-right">Sellable Value</TableHead>
              <TableHead>Alert</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((it) => {
              const isLow = it.sellable_qty <= it.minimum_stock_alert;
              return (
                <TableRow key={it.product_id}>
                  <TableCell>
                    <div>
                      <p className="font-semibold text-slate-900">{it.product_name}</p>
                      <span className="font-mono text-xs text-slate-500">{it.sku}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-semibold text-emerald-700">
                    {it.sellable_qty}
                  </TableCell>
                  <TableCell className="text-right text-amber-600">{it.reserved_qty}</TableCell>
                  <TableCell className="text-right font-medium">{it.available_qty}</TableCell>
                  <TableCell className="text-right text-red-600 font-medium">
                    {it.damaged_qty}
                  </TableCell>
                  <TableCell className="text-right text-slate-500">{it.missing_qty}</TableCell>
                  <TableCell className="text-right">{formatINR(it.average_cost)}</TableCell>
                  <TableCell className="text-right font-semibold">
                    {formatINR(it.sellable_value)}
                  </TableCell>
                  <TableCell>
                    {isLow ? (
                      <Badge variant="pending" className="gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Low ({it.minimum_stock_alert})
                      </Badge>
                    ) : (
                      <Badge variant="profit">Healthy</Badge>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      {/* Stock Adjustment Dialog */}
      <Dialog open={adjOpen} onOpenChange={setAdjOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Stock Adjustment / Write-Off</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdjustmentSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>SKU</Label>
              <Select value={adjProductId} onValueChange={setAdjProductId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {items.map((it) => (
                    <SelectItem key={it.product_id} value={it.product_id}>
                      {it.sku} — {it.product_name} (Sellable: {it.sellable_qty})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Movement Type</Label>
                <Select
                  value={adjType}
                  onValueChange={(v) =>
                    setAdjType(
                      v as
                        | 'stock_adjustment'
                        | 'damaged_stock'
                        | 'missing_stock'
                        | 'stock_write_off'
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stock_adjustment">Stock Adjustment</SelectItem>
                    <SelectItem value="damaged_stock">Damaged Stock</SelectItem>
                    <SelectItem value="missing_stock">Missing Stock</SelectItem>
                    <SelectItem value="stock_write_off">Stock Write-Off</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Inventory Bucket</Label>
                <Select
                  value={adjBucket}
                  onValueChange={(v) => setAdjBucket(v as 'sellable' | 'damaged' | 'missing')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sellable">Sellable</SelectItem>
                    <SelectItem value="damaged">Damaged</SelectItem>
                    <SelectItem value="missing">Missing</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Quantity Change (use negative to deduct, e.g. -2 or +5)</Label>
              <Input
                type="number"
                required
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Reason (Mandatory) *</Label>
              <Input
                required
                placeholder="e.g. Physical cycle count mismatch / Warehouse water damage"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAdjOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Post Ledger Entry
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  FileUp,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { extractPdfPagesInBrowser } from '@/lib/labels/pdf-browser';
import { parseLabelPages, type ParsedLabelOrder } from '@/lib/labels/parser';
import {
  bulkImportLabelOrdersAction,
  findExistingMarketplaceOrderIdsAction,
} from '@/lib/actions/label-import';
import { formatINR } from '@/lib/accounting/format';
import type { Marketplace, Product, Warehouse } from '@/types/database';
import { KpiCard } from '@/components/shared/kpi-card';
import { EmptyState } from '@/components/shared/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface ImportRowState extends ParsedLabelOrder {
  selected: boolean;
  isDuplicate: boolean;
  productId: string;
  resolvedPrice: number;
  resolvedDate: string;
}

interface ImportLabelsClientProps {
  marketplaces: Marketplace[];
  products: Product[];
  warehouses: Warehouse[];
}

export function ImportLabelsClient({
  marketplaces,
  products,
  warehouses,
}: ImportLabelsClientProps) {
  const router = useRouter();
  const meeshoMp = marketplaces.find((m) => m.slug === 'meesho') || marketplaces[0];

  const [marketplaceId, setMarketplaceId] = useState(meeshoMp?.id || '');
  const [defaultDate, setDefaultDate] = useState(new Date().toISOString().slice(0, 10));
  const [initialStatus, setInitialStatus] = useState<
    'new' | 'confirmed' | 'packed' | 'shipped' | 'delivered'
  >('packed');
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [rows, setRows] = useState<ImportRowState[]>([]);
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    skippedDuplicateCount: number;
    errors: string[];
  } | null>(null);

  const productBySku = useMemo(
    () => new Map(products.map((p) => [p.sku.trim().toUpperCase(), p])),
    [products]
  );

  const stats = useMemo(() => {
    const total = rows.length;
    const duplicates = rows.filter((r) => r.isDuplicate).length;
    const ready = rows.filter((r) => !r.isDuplicate && r.selected && r.productId).length;
    const unmatched = rows.filter((r) => !r.isDuplicate && !r.productId).length;
    return { total, duplicates, ready, unmatched };
  }, [rows]);

  if (products.length === 0) {
    return (
      <EmptyState
        title="Add at least one SKU first"
        description="Create your product SKUs first so extracted labels can match products, cost snapshots, and GST rates."
        actionLabel="Add First Product"
        actionHref="/products/new"
      />
    );
  }

  function matchProductForSku(skuRaw: string): Product | undefined {
    const clean = skuRaw.trim().toUpperCase();
    if (!clean) return undefined;
    if (productBySku.has(clean)) return productBySku.get(clean);
    return products.find(
      (p) =>
        p.sku.toUpperCase().includes(clean) ||
        clean.includes(p.sku.toUpperCase())
    );
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Please upload a PDF shipping label file');
      return;
    }

    setParsing(true);
    setImportResult(null);
    setFileName(file.name);

    try {
      const pages = await extractPdfPagesInBrowser(file);
      const mp = marketplaces.find((m) => m.id === marketplaceId);
      const extracted = parseLabelPages(pages, {
        marketplaceSlug: mp?.slug || 'meesho',
        knownSkus: products.map((p) => p.sku),
      });

      if (extracted.length === 0) {
        toast.warning(
          'No Order IDs detected in this PDF. Ensure it is a text-based shipping label PDF (not a scanned photo).'
        );
        setRows([]);
        return;
      }

      const dupCheck = await findExistingMarketplaceOrderIdsAction(
        marketplaceId,
        extracted.map((r) => r.marketplaceOrderId)
      );
      if (dupCheck.error) {
        toast.error(dupCheck.error);
        return;
      }

      const dupSet = new Set(dupCheck.existingIds.map((id) => id.toUpperCase()));

      const mapped: ImportRowState[] = extracted.map((item) => {
        const isDuplicate = dupSet.has(item.marketplaceOrderId.toUpperCase());
        const matchedProd = matchProductForSku(item.skuRaw);
        const fallbackProd = matchedProd || products[0];
        const price =
          item.sellingPrice && item.sellingPrice > 0
            ? item.sellingPrice
            : Number(fallbackProd?.selling_price || 0);

        return {
          ...item,
          isDuplicate,
          selected: !isDuplicate && Boolean(matchedProd),
          productId: matchedProd ? matchedProd.id : '',
          resolvedPrice: price,
          resolvedDate: item.orderDate || defaultDate,
        };
      });

      setRows(mapped);
      const dupCount = mapped.filter((r) => r.isDuplicate).length;
      toast.success(
        `Extracted ${mapped.length} orders from ${pages.length} page(s)${
          dupCount > 0 ? ` (${dupCount} duplicates flagged)` : ''
        }`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to parse PDF');
    } finally {
      setParsing(false);
    }
  }

  async function handleMarketplaceOrDateRefresh(nextMpId: string) {
    setMarketplaceId(nextMpId);
    if (rows.length === 0) return;

    const dupCheck = await findExistingMarketplaceOrderIdsAction(
      nextMpId,
      rows.map((r) => r.marketplaceOrderId)
    );
    const dupSet = new Set(dupCheck.existingIds.map((id) => id.toUpperCase()));
    setRows((prev) =>
      prev.map((r) => {
        const isDuplicate = dupSet.has(r.marketplaceOrderId.toUpperCase());
        return {
          ...r,
          isDuplicate,
          selected: isDuplicate ? false : Boolean(r.productId),
        };
      })
    );
  }

  function updateRow(tempId: string, patch: Partial<ImportRowState>) {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  }

  async function handleImport() {
    const toImport = rows.filter((r) => !r.isDuplicate && r.selected && r.productId);
    if (toImport.length === 0) {
      toast.error('No new valid orders selected to import');
      return;
    }

    setImporting(true);
    const res = await bulkImportLabelOrdersAction({
      marketplace_id: marketplaceId,
      warehouse_id: warehouses[0]?.id || '',
      initial_status: initialStatus,
      rows: toImport.map((r) => ({
        marketplace_order_id: r.marketplaceOrderId,
        order_date: r.resolvedDate,
        product_id: r.productId,
        quantity: r.quantity,
        selling_price: r.resolvedPrice,
        customer_name: r.customerName,
        shipping_state: r.shippingState,
        shipping_state_code: r.shippingStateCode,
        shipping_pincode: r.shippingPincode,
        courier: r.courier,
        awb: r.awb,
        payment_mode: r.paymentMode,
      })),
    });
    setImporting(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    const importedCount = res.importedCount ?? 0;
    const skippedDuplicateCount = res.skippedDuplicateCount ?? 0;
    setImportResult({
      importedCount,
      skippedDuplicateCount,
      errors: res.errors || [],
    });

    // Mark imported rows as duplicate so clicking again cannot double-upload
    const importedIds = new Set(toImport.map((r) => r.marketplaceOrderId.toUpperCase()));
    setRows((prev) =>
      prev.map((r) =>
        importedIds.has(r.marketplaceOrderId.toUpperCase())
          ? { ...r, isDuplicate: true, selected: false }
          : r
      )
    );

    toast.success(
      `Imported ${importedCount} new order(s)${
        skippedDuplicateCount > 0 ? ` · Skipped ${skippedDuplicateCount} duplicate(s)` : ''
      }`
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-blue-600" />
            1. Configure Upload & Select Daily Label PDF
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label>Marketplace</Label>
              <Select value={marketplaceId} onValueChange={handleMarketplaceOrDateRefresh}>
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

            <div className="space-y-1.5">
              <Label>Default Order Date (if missing on label)</Label>
              <Input
                type="date"
                value={defaultDate}
                onChange={(e) => setDefaultDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Initial Order Status</Label>
              <Select
                value={initialStatus}
                onValueChange={(v) =>
                  setInitialStatus(
                    v as 'new' | 'confirmed' | 'packed' | 'shipped' | 'delivered'
                  )
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">New</SelectItem>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                  <SelectItem value="packed">Packed (Recommended for labels)</SelectItem>
                  <SelectItem value="shipped">Shipped (Reserves stock)</SelectItem>
                  <SelectItem value="delivered">Delivered (Deducts stock)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center hover:border-blue-400 hover:bg-blue-50/40 transition-colors cursor-pointer">
            {parsing ? (
              <Loader2 className="h-8 w-8 animate-spin text-blue-600 mb-2" />
            ) : (
              <FileUp className="h-8 w-8 text-blue-600 mb-2" />
            )}
            <span className="text-sm font-semibold text-slate-900">
              {parsing
                ? 'Extracting orders from PDF...'
                : fileName
                  ? `Selected: ${fileName} (Tap to upload another PDF)`
                  : 'Tap or drop your daily Meesho / Flipkart / Amazon Label PDF'}
            </span>
            <span className="text-xs text-slate-500 mt-1 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Parsed locally in browser · PDF file is NOT stored in MongoDB
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={handleFileSelect}
              disabled={parsing}
            />
          </label>
        </CardContent>
      </Card>

      {importResult && (
        <Card className="border-emerald-200 bg-emerald-50/60">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Imported {importResult.importedCount} new order(s) · Skipped{' '}
                  {importResult.skippedDuplicateCount} duplicate(s)
                </p>
                {importResult.errors.length > 0 && (
                  <p className="text-xs text-red-700 mt-1">
                    {importResult.errors.slice(0, 3).join(' | ')}
                  </p>
                )}
              </div>
            </div>
            <Button asChild variant="success" size="sm">
              <Link href="/orders">View Orders List →</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {rows.length > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard title="Labels Found" value={String(stats.total)} tone="sales" />
            <KpiCard title="Ready to Import" value={String(stats.ready)} tone="profit" />
            <KpiCard
              title="Duplicates Skipped"
              value={String(stats.duplicates)}
              subtitle="Already in database"
              tone="pending"
            />
            <KpiCard
              title="Needs SKU Match"
              value={String(stats.unmatched)}
              subtitle="Select SKU below"
              tone={stats.unmatched > 0 ? 'loss' : 'default'}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-slate-500">
              Review extracted orders below. Duplicates are automatically unchecked and blocked from re-importing.
            </p>
            <Button
              variant="primary"
              disabled={importing || stats.ready === 0}
              onClick={handleImport}
              className="w-full sm:w-auto"
            >
              {importing && <Loader2 className="h-4 w-4 animate-spin" />}
              Import {stats.ready} New Order(s)
            </Button>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {rows.map((r) => (
              <Card
                key={r.tempId}
                className={`p-4 space-y-3 ${r.isDuplicate ? 'opacity-65 bg-slate-50' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      disabled={r.isDuplicate}
                      checked={r.selected}
                      onChange={(e) => updateRow(r.tempId, { selected: e.target.checked })}
                    />
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 truncate">
                        {r.marketplaceOrderId}
                      </p>
                      <p className="text-xs text-slate-500">
                        Page {r.pageNumber} · {r.shippingState || r.shippingPincode || 'State N/A'}
                        {r.courier ? ` · ${r.courier}` : ''}
                      </p>
                    </div>
                  </label>
                  {r.isDuplicate ? (
                    <Badge variant="pending">Duplicate</Badge>
                  ) : r.productId ? (
                    <Badge variant="profit">Ready</Badge>
                  ) : (
                    <Badge variant="loss">Map SKU</Badge>
                  )}
                </div>

                {!r.isDuplicate && (
                  <div className="space-y-2 border-t border-slate-100 pt-2">
                    <div className="space-y-1">
                      <Label>
                        Product SKU {r.skuRaw ? `(Label: ${r.skuRaw})` : '(Not detected)'}
                      </Label>
                      <Select
                        value={r.productId || 'none'}
                        onValueChange={(val) => {
                          const p = products.find((x) => x.id === val);
                          updateRow(r.tempId, {
                            productId: val === 'none' ? '' : val,
                            selected: val !== 'none',
                            resolvedPrice:
                              r.sellingPrice && r.sellingPrice > 0
                                ? r.sellingPrice
                                : Number(p?.selling_price || 0),
                          });
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select SKU" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">-- Select SKU --</SelectItem>
                          {products.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.sku} — {p.product_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label>Qty</Label>
                        <Input
                          type="number"
                          min="1"
                          value={r.quantity}
                          onChange={(e) =>
                            updateRow(r.tempId, { quantity: Math.max(1, Number(e.target.value)) })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Price (₹)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={r.resolvedPrice}
                          onChange={(e) =>
                            updateRow(r.tempId, { resolvedPrice: Number(e.target.value) })
                          }
                        />
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>

          {/* Desktop Table */}
          <Card className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">Inc</TableHead>
                  <TableHead>Order ID / Courier</TableHead>
                  <TableHead>Label SKU</TableHead>
                  <TableHead>Map to Product SKU</TableHead>
                  <TableHead className="w-20">Qty</TableHead>
                  <TableHead className="w-28">Price (₹)</TableHead>
                  <TableHead>State / Pin</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.tempId} className={r.isDuplicate ? 'opacity-60 bg-slate-50' : ''}>
                    <TableCell>
                      <input
                        type="checkbox"
                        disabled={r.isDuplicate}
                        checked={r.selected}
                        onChange={(e) => updateRow(r.tempId, { selected: e.target.checked })}
                      />
                    </TableCell>
                    <TableCell>
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {r.marketplaceOrderId}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {r.courier || 'Courier'} {r.awb ? `· ${r.awb}` : ''} · {r.resolvedDate}
                      </p>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600">
                      {r.skuRaw || '—'}
                    </TableCell>
                    <TableCell className="min-w-[210px]">
                      <Select
                        disabled={r.isDuplicate}
                        value={r.productId || 'none'}
                        onValueChange={(val) => {
                          const p = products.find((x) => x.id === val);
                          updateRow(r.tempId, {
                            productId: val === 'none' ? '' : val,
                            selected: val !== 'none',
                            resolvedPrice:
                              r.sellingPrice && r.sellingPrice > 0
                                ? r.sellingPrice
                                : Number(p?.selling_price || 0),
                          });
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Select SKU" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">-- Select SKU --</SelectItem>
                          {products.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.sku} ({formatINR(p.selling_price)})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min="1"
                        disabled={r.isDuplicate}
                        className="h-8 text-xs"
                        value={r.quantity}
                        onChange={(e) =>
                          updateRow(r.tempId, { quantity: Math.max(1, Number(e.target.value)) })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        disabled={r.isDuplicate}
                        className="h-8 text-xs"
                        value={r.resolvedPrice}
                        onChange={(e) =>
                          updateRow(r.tempId, { resolvedPrice: Number(e.target.value) })
                        }
                      />
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.shippingState || '—'}
                      {r.shippingPincode && (
                        <span className="block text-slate-400">{r.shippingPincode}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {r.isDuplicate ? (
                        <Badge variant="pending">Duplicate</Badge>
                      ) : r.productId ? (
                        <Badge variant="profit">New</Badge>
                      ) : (
                        <Badge variant="loss" className="gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          Map SKU
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}

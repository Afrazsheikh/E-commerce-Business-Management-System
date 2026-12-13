'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  FileUp,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  PackagePlus,
} from 'lucide-react';
import { extractPdfPagesInBrowser } from '@/lib/labels/pdf-browser';
import { parseLabelPages, type ParsedLabelOrder } from '@/lib/labels/parser';
import {
  bulkImportLabelOrdersAction,
  findExistingMarketplaceOrderIdsAction,
} from '@/lib/actions/label-import';
import { GST_RATES } from '@/lib/accounting/constants';
import { formatINR } from '@/lib/accounting/format';
import type { Marketplace, Product, Warehouse } from '@/types/database';
import { KpiCard } from '@/components/shared/kpi-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface ImportRowState extends ParsedLabelOrder {
  selected: boolean;
  isDuplicate: boolean;
  productId: string; // non-empty when mapped to an existing product
  newSkuKey: string; // non-empty when creating a new product automatically
  resolvedPrice: number;
  resolvedDate: string;
}

interface NewProductDraft {
  key: string;
  sku: string;
  product_name: string;
  hsn_code: string;
  variant_label: string;
  purchase_cost: string;
  packaging_cost: string;
  selling_price: string;
  gst_rate: string;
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
  const [newProductDrafts, setNewProductDrafts] = useState<Record<string, NewProductDraft>>({});
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    createdProductsCount: number;
    skippedDuplicateCount: number;
    errors: string[];
  } | null>(null);

  const productBySku = useMemo(
    () => new Map(products.map((p) => [p.sku.trim().toUpperCase(), p])),
    [products]
  );

  // Active new SKUs needed by currently selected non-duplicate rows
  const activeNewSkus = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (!r.isDuplicate && r.selected && !r.productId && r.newSkuKey) {
        counts.set(r.newSkuKey, (counts.get(r.newSkuKey) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([key, count]) => ({
      draft: newProductDrafts[key],
      count,
      key,
    })).filter((x) => Boolean(x.draft));
  }, [rows, newProductDrafts]);

  const stats = useMemo(() => {
    const total = rows.length;
    const duplicates = rows.filter((r) => r.isDuplicate).length;
    const ready = rows.filter(
      (r) => !r.isDuplicate && r.selected && (Boolean(r.productId) || Boolean(r.newSkuKey))
    ).length;
    const newProductsNeeded = activeNewSkus.length;
    return { total, duplicates, ready, newProductsNeeded };
  }, [rows, activeNewSkus]);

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
        setNewProductDrafts({});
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
      const drafts: Record<string, NewProductDraft> = {};

      const mapped: ImportRowState[] = extracted.map((item) => {
        const isDuplicate = dupSet.has(item.marketplaceOrderId.toUpperCase());
        const matchedProd = matchProductForSku(item.skuRaw);

        let newSkuKey = '';
        if (!matchedProd && !isDuplicate) {
          const fallbackSku =
            item.skuRaw.trim().toUpperCase() ||
            `SKU-${item.marketplaceOrderId.slice(-6).toUpperCase()}`;
          newSkuKey = fallbackSku;

          if (!drafts[newSkuKey]) {
            const variantParts = [item.size, item.color].filter(Boolean).join(' / ');
            drafts[newSkuKey] = {
              key: newSkuKey,
              sku: fallbackSku,
              product_name:
                item.productName && item.productName !== item.skuRaw
                  ? item.productName
                  : item.skuRaw
                    ? item.skuRaw
                    : `Product ${fallbackSku}`,
              hsn_code: item.hsnCode || '',
              variant_label: variantParts,
              purchase_cost: '0',
              packaging_cost: '0',
              selling_price: String(
                item.sellingPrice && item.sellingPrice > 0 ? item.sellingPrice : 0
              ),
              gst_rate: String(item.gstRate ?? 5),
            };
          }
        }

        const price =
          item.sellingPrice && item.sellingPrice > 0
            ? item.sellingPrice
            : Number(matchedProd?.selling_price || 0);

        return {
          ...item,
          isDuplicate,
          selected: !isDuplicate,
          productId: matchedProd ? matchedProd.id : '',
          newSkuKey,
          resolvedPrice: price,
          resolvedDate: item.orderDate || defaultDate,
        };
      });

      setNewProductDrafts(drafts);
      setRows(mapped);
      const dupCount = mapped.filter((r) => r.isDuplicate).length;
      const newSkuCount = Object.keys(drafts).length;
      toast.success(
        `Extracted ${mapped.length} orders · ${newSkuCount} new SKU(s)${
          dupCount > 0 ? ` · ${dupCount} duplicate(s) skipped` : ''
        }`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to parse PDF');
    } finally {
      setParsing(false);
    }
  }

  async function handleMarketplaceChange(nextMpId: string) {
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
          selected: !isDuplicate,
        };
      })
    );
  }

  function updateRow(tempId: string, patch: Partial<ImportRowState>) {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  }

  function updateNewDraft(key: string, patch: Partial<NewProductDraft>) {
    setNewProductDrafts((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      return { ...prev, [key]: { ...existing, ...patch } };
    });
  }

  async function handleImport() {
    const toImport = rows.filter(
      (r) => !r.isDuplicate && r.selected && (Boolean(r.productId) || Boolean(r.newSkuKey))
    );
    if (toImport.length === 0) {
      toast.error('No new valid orders selected to import');
      return;
    }

    const newProductsPayload = activeNewSkus.map(({ draft }) => ({
      sku: draft.sku.trim().toUpperCase(),
      product_name: draft.product_name.trim() || draft.sku,
      hsn_code: draft.hsn_code.trim(),
      variant_label: draft.variant_label.trim(),
      purchase_cost: Number(draft.purchase_cost || 0),
      packaging_cost: Number(draft.packaging_cost || 0),
      selling_price: Number(draft.selling_price || 0),
      gst_rate: Number(draft.gst_rate || 5),
    }));

    setImporting(true);
    const res = await bulkImportLabelOrdersAction({
      marketplace_id: marketplaceId,
      warehouse_id: warehouses[0]?.id || '',
      initial_status: initialStatus,
      new_products: newProductsPayload,
      rows: toImport.map((r) => {
        const draft = !r.productId && r.newSkuKey ? newProductDrafts[r.newSkuKey] : undefined;
        return {
          marketplace_order_id: r.marketplaceOrderId,
          order_date: r.resolvedDate,
          product_id: r.productId,
          new_sku_key: draft ? draft.sku.trim().toUpperCase() : '',
          quantity: r.quantity,
          selling_price:
            r.resolvedPrice > 0
              ? r.resolvedPrice
              : Number(draft?.selling_price || 0),
          discount: r.discount || 0,
          customer_name: r.customerName,
          shipping_address: r.shippingAddress,
          shipping_city: r.shippingCity,
          shipping_state: r.shippingState,
          shipping_state_code: r.shippingStateCode,
          shipping_pincode: r.shippingPincode,
          courier: r.courier,
          awb: r.awb,
          invoice_number: r.invoiceNumber,
          payment_mode: r.paymentMode,
        };
      }),
    });
    setImporting(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    const importedCount = res.importedCount ?? 0;
    const createdProductsCount = res.createdProductsCount ?? 0;
    const skippedDuplicateCount = res.skippedDuplicateCount ?? 0;

    setImportResult({
      importedCount,
      createdProductsCount,
      skippedDuplicateCount,
      errors: res.errors || [],
    });

    const importedIds = new Set(toImport.map((r) => r.marketplaceOrderId.toUpperCase()));
    setRows((prev) =>
      prev.map((r) =>
        importedIds.has(r.marketplaceOrderId.toUpperCase())
          ? { ...r, isDuplicate: true, selected: false }
          : r
      )
    );

    toast.success(
      `Imported ${importedCount} order(s)${
        createdProductsCount > 0 ? ` · Created ${createdProductsCount} product(s)` : ''
      }${skippedDuplicateCount > 0 ? ` · Skipped ${skippedDuplicateCount} duplicate(s)` : ''}`
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-blue-600" />
            1. Select Marketplace & Daily Label PDF
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label>Marketplace</Label>
              <Select value={marketplaceId} onValueChange={handleMarketplaceChange}>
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
              <Label>Default Order Date</Label>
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
              Parsed locally in browser · PDF is NOT stored · New SKUs are auto-created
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
                  Imported {importResult.importedCount} new order(s)
                  {importResult.createdProductsCount > 0
                    ? ` · Auto-created ${importResult.createdProductsCount} product(s)`
                    : ''}
                  {importResult.skippedDuplicateCount > 0
                    ? ` · Skipped ${importResult.skippedDuplicateCount} duplicate(s)`
                    : ''}
                </p>
                {importResult.errors.length > 0 && (
                  <p className="text-xs text-red-700 mt-1">
                    {importResult.errors.slice(0, 3).join(' | ')}
                  </p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/products">Products</Link>
              </Button>
              <Button asChild variant="success" size="sm">
                <Link href="/orders">View Orders →</Link>
              </Button>
            </div>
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
              title="New SKUs to Create"
              value={String(stats.newProductsNeeded)}
              subtitle={
                stats.newProductsNeeded === 0
                  ? 'All SKUs already exist'
                  : 'Enter purchase & packing cost'
              }
              tone={stats.newProductsNeeded > 0 ? 'sales' : 'profit'}
            />
          </div>

          {/* New Products Auto-Creation Card (ONLY shown if unadded SKUs exist!) */}
          {activeNewSkus.length > 0 ? (
            <Card className="border-blue-200 bg-blue-50/40">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                  <PackagePlus className="h-4 w-4 text-blue-600" />
                  2. New Products Detected ({activeNewSkus.length}) — Add Purchase & Packaging Cost
                </CardTitle>
                <CardDescription>
                  These SKUs are not in your Products list yet. Enter their purchase and packaging cost once — they will be saved automatically and skipped on future uploads.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {activeNewSkus.map(({ key, draft, count }) => (
                  <div
                    key={key}
                    className="rounded-xl border border-blue-200/80 bg-white p-3.5 sm:p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                        New SKU · Used in {count} order(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                      <div className="space-y-1">
                        <Label>SKU Code *</Label>
                        <Input
                          value={draft.sku}
                          onChange={(e) =>
                            updateNewDraft(key, { sku: e.target.value.toUpperCase() })
                          }
                        />
                      </div>
                      <div className="space-y-1 lg:col-span-2">
                        <Label>Product Name *</Label>
                        <Input
                          value={draft.product_name}
                          onChange={(e) => updateNewDraft(key, { product_name: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>HSN Code</Label>
                        <Input
                          placeholder="e.g. 843290"
                          value={draft.hsn_code}
                          onChange={(e) => updateNewDraft(key, { hsn_code: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Purchase Cost (₹) *</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0"
                          value={draft.purchase_cost}
                          onChange={(e) => updateNewDraft(key, { purchase_cost: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Packaging Cost (₹)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0"
                          value={draft.packaging_cost}
                          onChange={(e) => updateNewDraft(key, { packaging_cost: e.target.value })}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label>Price (₹)</Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={draft.selling_price}
                            onChange={(e) => updateNewDraft(key, { selling_price: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>GST %</Label>
                          <Select
                            value={draft.gst_rate}
                            onValueChange={(v) => updateNewDraft(key, { gst_rate: v })}
                          >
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
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              All SKUs in this PDF are already in your Products list — purchase & packaging costs are applied automatically (cost entry skipped).
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-slate-500">
              Review orders below. Duplicate Order IDs are automatically unchecked and blocked from re-importing.
            </p>
            <Button
              variant="primary"
              disabled={importing || stats.ready === 0}
              onClick={handleImport}
              className="w-full sm:w-auto"
            >
              {importing && <Loader2 className="h-4 w-4 animate-spin" />}
              Import {stats.ready} New Order(s)
              {stats.newProductsNeeded > 0 ? ` & Create ${stats.newProductsNeeded} SKU(s)` : ''}
            </Button>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {rows.map((r) => {
              const selectValue = r.productId
                ? r.productId
                : r.newSkuKey
                  ? `__NEW__:${r.newSkuKey}`
                  : 'none';

              return (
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
                      <Badge variant="profit">Existing SKU</Badge>
                    ) : (
                      <Badge variant="sales">Auto-Create SKU</Badge>
                    )}
                  </div>

                  {!r.isDuplicate && (
                    <div className="space-y-2 border-t border-slate-100 pt-2">
                      <div className="space-y-1">
                        <Label>
                          Product SKU {r.skuRaw ? `(Label: ${r.skuRaw})` : ''}
                        </Label>
                        <Select
                          value={selectValue}
                          onValueChange={(val) => {
                            if (val.startsWith('__NEW__:')) {
                              const key = val.replace('__NEW__:', '');
                              updateRow(r.tempId, {
                                productId: '',
                                newSkuKey: key,
                                selected: true,
                              });
                            } else {
                              const p = products.find((x) => x.id === val);
                              updateRow(r.tempId, {
                                productId: val,
                                newSkuKey: '',
                                selected: true,
                                resolvedPrice:
                                  r.sellingPrice && r.sellingPrice > 0
                                    ? r.sellingPrice
                                    : Number(p?.selling_price || 0),
                              });
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {r.newSkuKey && newProductDrafts[r.newSkuKey] && (
                              <SelectItem value={`__NEW__:${r.newSkuKey}`}>
                                + Auto-create: {newProductDrafts[r.newSkuKey].sku}
                              </SelectItem>
                            )}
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
                          <Label>Selling Price (₹)</Label>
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
              );
            })}
          </div>

          {/* Desktop Table */}
          <Card className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">Inc</TableHead>
                  <TableHead>Order ID / Courier</TableHead>
                  <TableHead>Label SKU</TableHead>
                  <TableHead>Product / SKU</TableHead>
                  <TableHead className="w-20">Qty</TableHead>
                  <TableHead className="w-28">Selling Price (₹)</TableHead>
                  <TableHead>State / Pin</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const selectValue = r.productId
                    ? r.productId
                    : r.newSkuKey
                      ? `__NEW__:${r.newSkuKey}`
                      : 'none';

                  return (
                    <TableRow
                      key={r.tempId}
                      className={r.isDuplicate ? 'opacity-60 bg-slate-50' : ''}
                    >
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
                      <TableCell className="min-w-[220px]">
                        <Select
                          disabled={r.isDuplicate}
                          value={selectValue}
                          onValueChange={(val) => {
                            if (val.startsWith('__NEW__:')) {
                              const key = val.replace('__NEW__:', '');
                              updateRow(r.tempId, {
                                productId: '',
                                newSkuKey: key,
                                selected: true,
                              });
                            } else {
                              const p = products.find((x) => x.id === val);
                              updateRow(r.tempId, {
                                productId: val,
                                newSkuKey: '',
                                selected: true,
                                resolvedPrice:
                                  r.sellingPrice && r.sellingPrice > 0
                                    ? r.sellingPrice
                                    : Number(p?.selling_price || 0),
                              });
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {r.newSkuKey && newProductDrafts[r.newSkuKey] && (
                              <SelectItem value={`__NEW__:${r.newSkuKey}`}>
                                + Auto-create: {newProductDrafts[r.newSkuKey].sku}
                              </SelectItem>
                            )}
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
                          <Badge variant="profit">Existing</Badge>
                        ) : (
                          <Badge variant="sales">Auto-Create</Badge>
                        )}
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

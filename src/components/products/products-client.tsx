'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Search,
  Package,
  Download,
  Archive,
  Eye,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { archiveProductAction } from '@/lib/actions/products';
import { deleteProductAction } from '@/lib/actions/delete';
import { formatINR } from '@/lib/accounting/format';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { InventorySummary, Product } from '@/types/database';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';

interface ProductsClientProps {
  products: Product[];
  stockSummary: InventorySummary[];
}

export function ProductsClient({ products, stockSummary }: ProductsClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const stockMap = useMemo(
    () => new Map(stockSummary.map((s) => [s.product_id, s])),
    [stockSummary]
  );

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return Array.from(set).sort();
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (q) {
        return (
          p.product_name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.product_group || '').toLowerCase().includes(q) ||
          (p.variant_label || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, search, categoryFilter, statusFilter]);

  async function handleArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    const res = await archiveProductAction(archiveTarget.id);
    setArchiving(false);
    setArchiveTarget(null);

    if (res.error) toast.error(res.error);
    else {
      toast.success(`Archived ${archiveTarget.sku}`);
      router.refresh();
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteProductAction(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);

    if (res.error) toast.error(res.error);
    else {
      toast.success(`Deleted ${deleteTarget.sku}`);
      router.refresh();
    }
  }

  const exportColumns = [
    { header: 'SKU', key: 'sku' as const, width: 18 },
    { header: 'Product Name', key: 'product_name' as const, width: 28 },
    { header: 'Variant', key: 'variant_label' as const, width: 16 },
    { header: 'Category', key: 'category' as const, width: 16 },
    { header: 'HSN', key: 'hsn_code' as const, width: 12 },
    { header: 'GST %', key: 'gst_rate' as const, width: 10 },
    { header: 'Purchase Cost', key: 'purchase_cost' as const, width: 14 },
    { header: 'Selling Price', key: 'selling_price' as const, width: 14 },
    {
      header: 'Sellable Stock',
      key: (p: Product) => stockMap.get(p.id)?.sellable_qty ?? 0,
      width: 14,
    },
    { header: 'Status', key: 'status' as const, width: 12 },
  ];

  if (products.length === 0) {
    return (
      <EmptyState
        icon={<Package className="h-6 w-6" />}
        title="No products added yet"
        description="Add your first SKU (e.g. TSHIRT-BLK-M) with HSN code, GST rate, purchase cost, and opening stock."
        actionLabel="Add First Product"
        actionHref="/products/new"
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="flex flex-1 flex-col sm:flex-row gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search by Product Name or SKU..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToCsv('products-master', filtered, exportColumns)}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportToExcel('products-master', 'Products', filtered, exportColumns)}
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {filtered.map((product) => {
          const st = stockMap.get(product.id);
          const sellable = st?.sellable_qty ?? 0;
          const damaged = st?.damaged_qty ?? 0;
          const isLow = sellable <= product.minimum_stock_alert;
          return (
            <Card key={product.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    href={`/products/${product.id}`}
                    className="font-semibold text-slate-900 hover:text-blue-600 block truncate"
                  >
                    {product.product_name}
                  </Link>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                      {product.sku}
                    </span>
                    <span className="text-xs text-slate-500">{product.category}</span>
                  </div>
                </div>
                <Badge
                  variant={
                    product.status === 'active'
                      ? 'profit'
                      : product.status === 'inactive'
                        ? 'pending'
                        : 'secondary'
                  }
                >
                  {product.status}
                </Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs border-t border-slate-100 pt-2.5">
                <div>
                  <span className="text-slate-400 block">Cost / Price</span>
                  <span className="font-semibold text-slate-900">
                    {formatINR(product.purchase_cost)} / {formatINR(product.selling_price)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Sellable</span>
                  <span className={`font-semibold ${isLow ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {sellable} units
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Damaged</span>
                  <span className="font-semibold text-red-600">{damaged}</span>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <Button asChild variant="outline" size="sm" className="flex-1">
                  <Link href={`/products/${product.id}`}>View / Edit</Link>
                </Button>
                {product.status !== 'archived' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setArchiveTarget(product)}
                  >
                    Archive
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteTarget(product)}
                  title="Delete SKU"
                >
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>
            </Card>
          );
        })}
        {filtered.length === 0 && (
          <Card className="p-6 text-center text-sm text-slate-500">
            No products match your search/filter criteria.
          </Card>
        )}
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product / SKU</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>HSN / GST</TableHead>
              <TableHead className="text-right">Cost</TableHead>
              <TableHead className="text-right">Selling Price</TableHead>
              <TableHead className="text-right">Sellable Stock</TableHead>
              <TableHead className="text-right">Damaged</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((product) => {
              const st = stockMap.get(product.id);
              const sellable = st?.sellable_qty ?? 0;
              const damaged = st?.damaged_qty ?? 0;
              const isLow = sellable <= product.minimum_stock_alert;

              return (
                <TableRow key={product.id}>
                  <TableCell>
                    <div>
                      <Link
                        href={`/products/${product.id}`}
                        className="font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {product.product_name}
                      </Link>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                          {product.sku}
                        </span>
                        {product.variant_label && (
                          <span className="text-xs text-slate-500">{product.variant_label}</span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{product.category}</TableCell>
                  <TableCell>
                    <div className="text-xs">
                      <span className="text-slate-700">{product.hsn_code || '—'}</span>
                      <span className="text-slate-400"> · {product.gst_rate}%</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {formatINR(product.purchase_cost)}
                  </TableCell>
                  <TableCell className="text-right font-medium text-blue-600">
                    {formatINR(product.selling_price)}
                  </TableCell>
                  <TableCell className="text-right">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        isLow ? 'text-amber-600' : 'text-slate-900'
                      }`}
                    >
                      {isLow && <AlertTriangle className="h-3.5 w-3.5" />}
                      {sellable}
                    </span>
                  </TableCell>
                  <TableCell className="text-right text-red-600 font-medium">{damaged}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        product.status === 'active'
                          ? 'profit'
                          : product.status === 'inactive'
                            ? 'pending'
                            : 'secondary'
                      }
                    >
                      {product.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/products/${product.id}`}>
                          <Eye className="h-4 w-4" />
                        </Link>
                      </Button>
                      {product.status !== 'archived' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setArchiveTarget(product)}
                          title="Archive SKU"
                        >
                          <Archive className="h-4 w-4 text-slate-500 hover:text-amber-600" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(product)}
                        title="Delete SKU"
                      >
                        <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-8 text-slate-500">
                  No products match your search/filter criteria.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => !open && setArchiveTarget(null)}
        title="Archive Product SKU?"
        description={`Are you sure you want to archive ${archiveTarget?.sku}? Historical orders, returns, and inventory movements will remain preserved.`}
        confirmLabel="Archive SKU"
        loading={archiving}
        onConfirm={handleArchive}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Product SKU?"
        description={`Permanently delete ${deleteTarget?.sku}? (SKUs referenced by existing orders or purchases must be archived instead or have their orders deleted first.)`}
        confirmLabel="Delete SKU"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}

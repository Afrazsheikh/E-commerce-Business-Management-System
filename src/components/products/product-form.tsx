'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { GST_RATES } from '@/lib/accounting/constants';
import { createProductAction, updateProductAction } from '@/lib/actions/products';
import type { Product } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface ProductFormProps {
  mode: 'create' | 'edit';
  initial?: Product;
}

export function ProductForm({ mode, initial }: ProductFormProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const [productName, setProductName] = useState(initial?.product_name ?? '');
  const [productGroup, setProductGroup] = useState(initial?.product_group ?? '');
  const [variantLabel, setVariantLabel] = useState(initial?.variant_label ?? '');
  const [sku, setSku] = useState(initial?.sku ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'Apparel');
  const [hsnCode, setHsnCode] = useState(initial?.hsn_code ?? '');
  const [gstRate, setGstRate] = useState(String(initial?.gst_rate ?? 18));
  const [purchaseCost, setPurchaseCost] = useState(String(initial?.purchase_cost ?? 0));
  const [packagingCost, setPackagingCost] = useState(
    String(initial?.default_packaging_cost ?? 0)
  );
  const [sellingPrice, setSellingPrice] = useState(String(initial?.selling_price ?? 0));
  const [openingStock, setOpeningStock] = useState(String(initial?.opening_stock ?? 0));
  const [minAlert, setMinAlert] = useState(String(initial?.minimum_stock_alert ?? 5));
  const [status, setStatus] = useState<'active' | 'inactive' | 'archived'>(
    initial?.status ?? 'active'
  );
  const [description, setDescription] = useState(initial?.description ?? '');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    const payload = {
      id: initial?.id,
      product_name: productName,
      product_group: productGroup,
      variant_label: variantLabel,
      sku,
      category,
      description,
      hsn_code: hsnCode,
      gst_rate: Number(gstRate),
      purchase_cost: Number(purchaseCost),
      default_packaging_cost: Number(packagingCost),
      selling_price: Number(sellingPrice),
      opening_stock: Number(openingStock),
      minimum_stock_alert: Number(minAlert),
      status,
    };

    const res =
      mode === 'create'
        ? await createProductAction(payload)
        : await updateProductAction(payload);

    setSaving(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success(mode === 'create' ? 'Product SKU created' : 'Product SKU updated');
    if (mode === 'create' && 'id' in res && res.id) {
      router.push(`/products/${res.id}`);
    } else {
      router.refresh();
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{mode === 'create' ? 'SKU Details' : `Edit ${initial?.sku}`}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="product_name">Product Name *</Label>
            <Input
              id="product_name"
              required
              placeholder="e.g. Cotton T-Shirt"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sku">SKU Code *</Label>
            <Input
              id="sku"
              required
              placeholder="e.g. TSHIRT-BLK-M"
              value={sku}
              onChange={(e) => setSku(e.target.value.toUpperCase())}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product_group">Product Group (for variants)</Label>
            <Input
              id="product_group"
              placeholder="e.g. Cotton T-Shirt"
              value={productGroup}
              onChange={(e) => setProductGroup(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="variant_label">Variant (Color / Size)</Label>
            <Input
              id="variant_label"
              placeholder="e.g. Black / M"
              value={variantLabel}
              onChange={(e) => setVariantLabel(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="category">Category *</Label>
            <Input
              id="category"
              required
              placeholder="Apparel, Home & Kitchen, Electronics..."
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="hsn_code">HSN Code</Label>
            <Input
              id="hsn_code"
              placeholder="e.g. 6109"
              value={hsnCode}
              onChange={(e) => setHsnCode(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>GST Rate (%)</Label>
            <Select value={gstRate} onValueChange={setGstRate}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GST_RATES.map((rate) => (
                  <SelectItem key={rate} value={String(rate)}>
                    {rate}% GST
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Product Status</Label>
            <Select
              value={status}
              onValueChange={(v) => setStatus(v as 'active' | 'inactive' | 'archived')}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="purchase_cost">Purchase Cost (₹) *</Label>
            <Input
              id="purchase_cost"
              type="number"
              step="0.01"
              min="0"
              required
              value={purchaseCost}
              onChange={(e) => setPurchaseCost(e.target.value)}
            />
            {mode === 'edit' && (
              <p className="text-[11px] text-slate-500">
                Updating purchase cost only affects future orders; past order snapshots stay locked.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="default_packaging_cost">Default Packaging Cost / Unit (₹)</Label>
            <Input
              id="default_packaging_cost"
              type="number"
              step="0.01"
              min="0"
              value={packagingCost}
              onChange={(e) => setPackagingCost(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="selling_price">Default Selling Price (₹) *</Label>
            <Input
              id="selling_price"
              type="number"
              step="0.01"
              min="0"
              required
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
            />
          </div>

          {mode === 'create' && (
            <div className="space-y-1.5">
              <Label htmlFor="opening_stock">Opening Stock (Units)</Label>
              <Input
                id="opening_stock"
                type="number"
                min="0"
                value={openingStock}
                onChange={(e) => setOpeningStock(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="min_alert">Minimum Stock Alert (Units)</Label>
            <Input
              id="min_alert"
              type="number"
              min="0"
              value={minAlert}
              onChange={(e) => setMinAlert(e.target.value)}
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="description">Description / Notes</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional product notes, dimensions, or weight..."
            />
          </div>

          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {mode === 'create' ? 'Create Product SKU' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

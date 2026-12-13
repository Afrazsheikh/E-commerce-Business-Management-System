'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Trash2, Loader2, Save } from 'lucide-react';
import { INDIAN_STATES } from '@/lib/accounting/constants';
import { round2, splitGstFromInclusive } from '@/lib/accounting/gst';
import { formatINR } from '@/lib/accounting/format';
import { createOrderAction } from '@/lib/actions/orders';
import type { Marketplace, Product, Warehouse } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/empty-state';

interface OrderLineDraft {
  product_id: string;
  quantity: number;
  selling_price: number;
  discount: number;
  commission: number;
  forward_shipping_fee: number;
  closing_fee: number;
  collection_fee: number;
  other_marketplace_fees: number;
  gst_on_marketplace_fees: number;
  marketplace_fee_itc_eligible: boolean;
  other_direct_costs: number;
}

interface NewOrderFormProps {
  marketplaces: Marketplace[];
  products: Product[];
  warehouses: Warehouse[];
  sellerStateCode: string;
}

export function NewOrderForm({
  marketplaces,
  products,
  warehouses,
  sellerStateCode,
}: NewOrderFormProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const defaultMp = marketplaces[0];
  const defaultProd = products[0];

  const [marketplaceId, setMarketplaceId] = useState(defaultMp?.id || '');
  const [marketplaceOrderId, setMarketplaceOrderId] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [initialStatus, setInitialStatus] = useState<
    'new' | 'confirmed' | 'packed' | 'shipped' | 'delivered'
  >('delivered');
  const [customerName, setCustomerName] = useState('');
  const [shippingState, setShippingState] = useState('Maharashtra');
  const [shippingStateCode, setShippingStateCode] = useState('27');
  const [shippingPincode] = useState('');
  const [warehouseId] = useState(warehouses[0]?.id || '');
  const [orderNotes, setOrderNotes] = useState('');

  const buildDefaultLine = (mp: Marketplace | undefined, prod: Product | undefined): OrderLineDraft => {
    const price = Number(prod?.selling_price || 0);
    const comm = mp
      ? round2((price * Number(mp.default_commission_pct || 0)) / 100 + Number(mp.default_commission_fixed || 0))
      : 0;
    const ship = Number(mp?.default_forward_shipping || 0);
    const close = Number(mp?.default_closing_fee || 0);
    const coll = Number(mp?.default_collection_fee || 0);
    const other = Number(mp?.default_other_charges || 0);
    const feeGst = mp
      ? round2(((comm + ship + close + coll + other) * Number(mp.gst_on_fees_rate || 18)) / 100)
      : 0;

    return {
      product_id: prod?.id || '',
      quantity: 1,
      selling_price: price,
      discount: 0,
      commission: comm,
      forward_shipping_fee: ship,
      closing_fee: close,
      collection_fee: coll,
      other_marketplace_fees: other,
      gst_on_marketplace_fees: feeGst,
      marketplace_fee_itc_eligible: false,
      other_direct_costs: 0,
    };
  };

  const [items, setItems] = useState<OrderLineDraft[]>(() =>
    defaultProd ? [buildDefaultLine(defaultMp, defaultProd)] : []
  );

  if (products.length === 0) {
    return (
      <EmptyState
        title="No active products found"
        description="Create at least one active product SKU before logging orders."
        actionLabel="Add Product SKU"
        actionHref="/products/new"
      />
    );
  }

  const currentMp = marketplaces.find((m) => m.id === marketplaceId);
  const isInterstate = Boolean(shippingStateCode && shippingStateCode !== sellerStateCode);

  function handleMarketplaceChange(newMpId: string) {
    setMarketplaceId(newMpId);
    const mp = marketplaces.find((m) => m.id === newMpId);
    setItems((prev) =>
      prev.map((line) => {
        const prod = products.find((p) => p.id === line.product_id);
        return {
          ...buildDefaultLine(mp, prod),
          quantity: line.quantity,
          selling_price: line.selling_price,
          discount: line.discount,
        };
      })
    );
  }

  function updateItem(idx: number, patch: Partial<OrderLineDraft>) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  function applyMarketplaceDefaultsToItem(idx: number, prodId: string) {
    const prod = products.find((p) => p.id === prodId);
    updateItem(idx, buildDefaultLine(currentMp, prod));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await createOrderAction({
      marketplace_id: marketplaceId,
      marketplace_order_id: marketplaceOrderId,
      order_date: orderDate,
      initial_status: initialStatus,
      customer_name: customerName,
      customer_reference: '',
      shipping_state: shippingState,
      shipping_state_code: shippingStateCode,
      shipping_pincode: shippingPincode,
      warehouse_id: warehouseId,
      order_notes: orderNotes,
      items,
    });
    setSaving(false);

    if (res.error) {
      toast.error(res.error);
      if ('id' in res && res.id) router.push(`/orders/${res.id}`);
      return;
    }

    toast.success('Order created successfully');
    router.push(`/orders/${res.id}`);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Order Header & Shipping Details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label>Marketplace *</Label>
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
            <Label>Marketplace Order ID *</Label>
            <Input
              required
              placeholder="e.g. OD4298374928"
              value={marketplaceOrderId}
              onChange={(e) => setMarketplaceOrderId(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Order Date *</Label>
            <Input
              type="date"
              required
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Order Status *</Label>
            <Select
              value={initialStatus}
              onValueChange={(v) =>
                setInitialStatus(v as 'new' | 'confirmed' | 'packed' | 'shipped' | 'delivered')
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="confirmed">Confirmed</SelectItem>
                <SelectItem value="packed">Packed</SelectItem>
                <SelectItem value="shipped">Shipped (reserves stock)</SelectItem>
                <SelectItem value="delivered">Delivered (deducts sellable stock)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Shipping State (GST Place of Supply)</Label>
            <Select
              value={shippingState}
              onValueChange={(val) => {
                const found = INDIAN_STATES.find((s) => s.name === val);
                setShippingState(val);
                setShippingStateCode(found?.code || '');
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INDIAN_STATES.map((s) => (
                  <SelectItem key={s.code} value={s.name}>
                    {s.name} ({s.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-slate-500">
              {isInterstate ? 'Inter-state → IGST applies' : 'Intra-state → CGST + SGST applies'}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Customer Name (Optional)</Label>
            <Input
              placeholder="Buyer name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Order Items & Marketplace Fee Breakdown</CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setItems((prev) => [...prev, buildDefaultLine(currentMp, defaultProd)])}
          >
            <Plus className="h-3.5 w-3.5" />
            Add SKU
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          {items.map((line, idx) => {
            const prod = products.find((p) => p.id === line.product_id);
            const gross = Math.max(0, round2(line.selling_price * line.quantity - line.discount));
            const gst = splitGstFromInclusive(gross, Number(prod?.gst_rate || 0), isInterstate);
            const cogs = round2(Number(prod?.purchase_cost || 0) * line.quantity);
            const totalFees =
              line.commission +
              line.forward_shipping_fee +
              line.closing_fee +
              line.collection_fee +
              line.other_marketplace_fees +
              (line.marketplace_fee_itc_eligible ? 0 : line.gst_on_marketplace_fees) +
              line.other_direct_costs;
            const estProfit = round2(gst.taxableValue - cogs - totalFees);

            return (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold uppercase text-slate-600">
                    Line Item #{idx + 1}
                  </span>
                  {items.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <Label>Product SKU *</Label>
                    <Select
                      value={line.product_id}
                      onValueChange={(val) => applyMarketplaceDefaultsToItem(idx, val)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {products.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.sku} — {p.product_name} (Cost: ₹{p.purchase_cost})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Quantity *</Label>
                    <Input
                      type="number"
                      min="1"
                      required
                      value={line.quantity}
                      onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Unit Selling Price (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={line.selling_price}
                      onChange={(e) => updateItem(idx, { selling_price: Number(e.target.value) })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                  <div className="space-y-1">
                    <Label>Discount (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.discount}
                      onChange={(e) => updateItem(idx, { discount: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Commission (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.commission}
                      onChange={(e) => updateItem(idx, { commission: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Shipping Fee (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.forward_shipping_fee}
                      onChange={(e) =>
                        updateItem(idx, { forward_shipping_fee: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Closing Fee (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.closing_fee}
                      onChange={(e) => updateItem(idx, { closing_fee: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Collection (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.collection_fee}
                      onChange={(e) => updateItem(idx, { collection_fee: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Other MP Fee (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.other_marketplace_fees}
                      onChange={(e) =>
                        updateItem(idx, { other_marketplace_fees: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>GST on Fees (₹)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.gst_on_marketplace_fees}
                      onChange={(e) =>
                        updateItem(idx, { gst_on_marketplace_fees: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200 text-xs">
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={line.marketplace_fee_itc_eligible}
                      onCheckedChange={(checked) =>
                        updateItem(idx, { marketplace_fee_itc_eligible: checked })
                      }
                    />
                    <span className="text-slate-600">Marketplace Fee GST eligible for ITC</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <span>Taxable: {formatINR(gst.taxableValue)}</span>
                    <span>Output GST ({gst.gstRate}%): {formatINR(gst.totalGst)}</span>
                    <span>Cost Snapshot: {formatINR(cogs)}</span>
                    <span
                      className={`font-bold ${
                        estProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      Est. Contribution: {formatINR(estProfit)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="space-y-1.5">
            <Label>Order Notes</Label>
            <Textarea
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Optional delivery or packaging notes..."
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => router.push('/orders')}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Order
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

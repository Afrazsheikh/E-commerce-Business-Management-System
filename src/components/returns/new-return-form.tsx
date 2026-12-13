'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { CONDITION_LABELS, RETURN_TYPE_LABELS } from '@/lib/accounting/constants';
import { createReturnAction } from '@/lib/actions/returns';
import type { Marketplace, Order, OrderItem, ProductCondition, ReturnType } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState } from '@/components/shared/empty-state';

interface NewReturnFormProps {
  orders: Order[];
  orderItems: OrderItem[];
  marketplaces: Marketplace[];
  preselectedOrderId?: string;
}

export function NewReturnForm({
  orders,
  orderItems,
  marketplaces,
  preselectedOrderId,
}: NewReturnFormProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const initialOrderId =
    preselectedOrderId && orders.some((o) => o.id === preselectedOrderId)
      ? preselectedOrderId
      : orders[0]?.id || '';

  const [orderId, setOrderId] = useState(initialOrderId);
  const [returnType, setReturnType] = useState<ReturnType>('customer_return');
  const [returnDate, setReturnDate] = useState(new Date().toISOString().slice(0, 10));
  const [returnReason, setReturnReason] = useState('');

  const selectedOrder = orders.find((o) => o.id === orderId);
  const selectedMp = marketplaces.find((m) => m.id === selectedOrder?.marketplace_id);
  const itemsForOrder = useMemo(
    () => orderItems.filter((oi) => oi.order_id === orderId),
    [orderItems, orderId]
  );

  const [orderItemId, setOrderItemId] = useState(itemsForOrder[0]?.id || '');
  const activeItem = itemsForOrder.find((i) => i.id === orderItemId) || itemsForOrder[0];

  const [returnQty, setReturnQty] = useState('1');
  const [refundAmount, setRefundAmount] = useState(
    String(activeItem ? Number(activeItem.selling_price) : 0)
  );
  const [returnShippingFee, setReturnShippingFee] = useState(
    String(selectedMp?.default_return_shipping_fee ?? 0)
  );
  const [otherCharges, setOtherCharges] = useState('0');
  const [feeGst, setFeeGst] = useState('0');
  const [processNow, setProcessNow] = useState(false);
  const [condition, setCondition] = useState<ProductCondition>('good_resellable');
  const [wrongDesc, setWrongDesc] = useState('');
  const [createClaim, setCreateClaim] = useState(false);
  const [claimAmount, setClaimAmount] = useState('0');
  const [claimRef, setClaimRef] = useState('');

  if (orders.length === 0) {
    return (
      <EmptyState
        title="No eligible orders found"
        description="Create an order first before logging a customer return or RTO."
        actionLabel="Create Order"
        actionHref="/orders/new"
      />
    );
  }

  function handleOrderChange(newOrderId: string) {
    setOrderId(newOrderId);
    const ord = orders.find((o) => o.id === newOrderId);
    const mp = marketplaces.find((m) => m.id === ord?.marketplace_id);
    const firstItem = orderItems.find((i) => i.order_id === newOrderId);
    setOrderItemId(firstItem?.id || '');
    setRefundAmount(
      returnType === 'rto' ? '0' : String(firstItem ? Number(firstItem.selling_price) : 0)
    );
    if (mp) {
      setReturnShippingFee(
        returnType === 'rto'
          ? String(mp.default_rto_fee ?? 0)
          : String(mp.default_return_shipping_fee ?? 0)
      );
    }
  }

  function handleTypeChange(nextType: ReturnType) {
    setReturnType(nextType);
    if (selectedMp) {
      setReturnShippingFee(
        nextType === 'rto'
          ? String(selectedMp.default_rto_fee ?? 0)
          : String(selectedMp.default_return_shipping_fee ?? 0)
      );
    }
    if (nextType === 'rto') {
      setRefundAmount('0');
    } else if (activeItem) {
      setRefundAmount(String(Number(activeItem.selling_price) * Number(returnQty || 1)));
    }
    if (
      nextType === 'wrong_product_return' ||
      nextType === 'empty_box_return' ||
      nextType === 'damaged_product_return'
    ) {
      setCreateClaim(true);
      setClaimAmount(String(activeItem ? Number(activeItem.product_cost_snapshot) : 0));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeItem) {
      toast.error('No item selected for this order');
      return;
    }

    setSaving(true);
    const res = await createReturnAction({
      order_id: orderId,
      return_date: returnDate,
      return_type: returnType,
      return_reason: returnReason,
      return_shipping_fee: Number(returnShippingFee),
      other_marketplace_charges: Number(otherCharges),
      marketplace_fee_gst: Number(feeGst),
      notes: '',
      items: [
        {
          order_item_id: activeItem.id,
          return_quantity: Number(returnQty),
          refund_amount: returnType === 'rto' ? 0 : Number(refundAmount),
        },
      ],
      process_inspection_now: processNow,
      initial_condition: processNow ? condition : 'under_inspection',
      wrong_item_description: wrongDesc,
      create_claim: createClaim,
      claim_amount: Number(claimAmount),
      claim_reference: claimRef,
    });
    setSaving(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success('Return / RTO recorded');
    router.push(`/returns/${res.id}`);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Return & Order Details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Original Order *</Label>
            <Select value={orderId} onValueChange={handleOrderChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {orders.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.marketplace_name} · {o.marketplace_order_id} ({o.order_date})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Return Type *</Label>
            <Select value={returnType} onValueChange={(v) => handleTypeChange(v as ReturnType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(RETURN_TYPE_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Order SKU Item *</Label>
            <Select
              value={activeItem?.id || ''}
              onValueChange={(val) => {
                setOrderItemId(val);
                const found = itemsForOrder.find((i) => i.id === val);
                if (found && returnType !== 'rto') {
                  setRefundAmount(String(Number(found.selling_price) * Number(returnQty || 1)));
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {itemsForOrder.map((it) => (
                  <SelectItem key={it.id} value={it.id}>
                    {it.sku} — Ordered: {it.quantity} (₹{it.selling_price})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Return Date *</Label>
            <Input
              type="date"
              required
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Return Quantity *</Label>
            <Input
              type="number"
              min="1"
              max={activeItem?.quantity || 100}
              required
              value={returnQty}
              onChange={(e) => setReturnQty(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Customer Refund Amount (₹, 0 for RTO)</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              disabled={returnType === 'rto'}
              value={returnType === 'rto' ? '0' : refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Return / RTO Shipping Fee (₹, can be 0)</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={returnShippingFee}
              onChange={(e) => setReturnShippingFee(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Other Marketplace Charges + Fee GST (₹)</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="Other fee"
                value={otherCharges}
                onChange={(e) => setOtherCharges(e.target.value)}
              />
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="Fee GST"
                value={feeGst}
                onChange={(e) => setFeeGst(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <Label>Return Reason / Evidence Notes</Label>
            <Textarea
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="e.g. Size mismatch / Customer not available / Wrong brick received in parcel"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Physical Inspection & Marketplace Claim</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
            <div>
              <p className="text-sm font-medium text-slate-900">
                Physically Received & Inspect Immediately
              </p>
              <p className="text-xs text-slate-500">
                Leave OFF if return is still in transit. Pending returns never auto-restore sellable inventory.
              </p>
            </div>
            <Switch checked={processNow} onCheckedChange={setProcessNow} />
          </div>

          {processNow && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 border border-slate-200">
              <div className="space-y-1.5">
                <Label>Inspected Product Condition *</Label>
                <Select
                  value={condition}
                  onValueChange={(v) => setCondition(v as ProductCondition)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CONDITION_LABELS)
                      .filter(([k]) => k !== 'under_inspection')
                      .map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Wrong Item / Inspection Description</Label>
                <Input
                  placeholder="Describe damaged or wrong item received"
                  value={wrongDesc}
                  onChange={(e) => setWrongDesc(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
            <div>
              <p className="text-sm font-medium text-slate-900">File Marketplace Claim (SPF / Safe-T)</p>
              <p className="text-xs text-slate-500">
                Pending claims are tracked separately and never counted as profit until recovered.
              </p>
            </div>
            <Switch checked={createClaim} onCheckedChange={setCreateClaim} />
          </div>

          {createClaim && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg bg-amber-50/50 p-4 border border-amber-200">
              <div className="space-y-1.5">
                <Label>Claim Amount (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={claimAmount}
                  onChange={(e) => setClaimAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Claim Reference / Ticket ID</Label>
                <Input
                  placeholder="Optional (auto-generated if blank)"
                  value={claimRef}
                  onChange={(e) => setClaimRef(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.push('/returns')}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Return / RTO
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

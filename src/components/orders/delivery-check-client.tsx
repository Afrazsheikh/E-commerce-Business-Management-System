'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { toast } from 'sonner';
import {
  MapPin,
  CheckCircle2,
  Truck,
  RotateCcw,
  Clock,
  Loader2,
  PackageCheck,
} from 'lucide-react';
import {
  markOrderDeliveredQuickAction,
  markOrderInTransitSnoozeAction,
  markOrderReturnOutcomeAction,
} from '@/lib/actions/delivery-check';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import type { Marketplace, Order, OrderItem, ProductCondition } from '@/types/database';
import { KpiCard } from '@/components/shared/kpi-card';
import { EmptyState } from '@/components/shared/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface DeliveryCheckClientProps {
  orders: Order[];
  orderItems: OrderItem[];
  marketplaces: Marketplace[];
}

export function DeliveryCheckClient({
  orders,
  orderItems,
  marketplaces,
}: DeliveryCheckClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<'due' | 'all' | 'snoozed'>('due');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Return / RTO modal state
  const [outcomeTarget, setOutcomeTarget] = useState<{
    order: Order;
    outcome: 'rto' | 'customer_return';
  } | null>(null);
  const [reverseCost, setReverseCost] = useState('0');
  const [condition, setCondition] = useState<ProductCondition>('good_resellable');
  const [notes, setNotes] = useState('');
  const [savingReturn, setSavingReturn] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);

  const itemsByOrder = useMemo(() => {
    const map = new Map<string, OrderItem[]>();
    for (const oi of orderItems) {
      const list = map.get(oi.order_id) || [];
      list.push(oi);
      map.set(oi.order_id, list);
    }
    return map;
  }, [orderItems]);

  const mpMap = useMemo(
    () => new Map(marketplaces.map((m) => [m.id, m])),
    [marketplaces]
  );

  const enriched = useMemo(() => {
    const now = new Date();
    return orders.map((o) => {
      let daysOld = 0;
      try {
        daysOld = Math.max(0, differenceInCalendarDays(now, parseISO(o.order_date)));
      } catch {
        daysOld = 0;
      }
      const isSnoozed = Boolean(o.next_reminder_date && o.next_reminder_date > todayStr);
      const isDue4Days = daysOld >= 4 && !isSnoozed;
      const locationLabel =
        [o.shipping_city || o.shipping_state, o.shipping_pincode]
          .filter(Boolean)
          .join(' — ') || 'Location Not Specified';

      return {
        order: o,
        daysOld,
        isSnoozed,
        isDue4Days,
        locationLabel,
        items: itemsByOrder.get(o.id) || [],
      };
    });
  }, [orders, itemsByOrder, todayStr]);

  const counts = useMemo(() => {
    const due = enriched.filter((e) => e.isDue4Days).length;
    const snoozed = enriched.filter((e) => e.isSnoozed).length;
    const all = enriched.length;
    return { due, snoozed, all };
  }, [enriched]);

  const visibleList = useMemo(() => {
    if (tab === 'due') return enriched.filter((e) => e.isDue4Days);
    if (tab === 'snoozed') return enriched.filter((e) => e.isSnoozed);
    return enriched;
  }, [enriched, tab]);

  // Group stack by Location
  const groupedByLocation = useMemo(() => {
    const groups = new Map<string, typeof visibleList>();
    for (const entry of visibleList) {
      const list = groups.get(entry.locationLabel) || [];
      list.push(entry);
      groups.set(entry.locationLabel, list);
    }
    // Sort locations with most due/oldest orders first
    return Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [visibleList]);

  async function handleYesDelivered(orderId: string) {
    setBusyOrderId(orderId);
    const res = await markOrderDeliveredQuickAction(orderId);
    setBusyOrderId(null);
    if (res.error) toast.error(res.error);
    else {
      toast.success('Marked Delivered! Revenue & stock updated.');
      router.refresh();
    }
  }

  async function handleStillInTransit(orderId: string) {
    setBusyOrderId(orderId);
    const res = await markOrderInTransitSnoozeAction(orderId, 2);
    setBusyOrderId(null);
    if (res.error) toast.error(res.error);
    else {
      toast.info(`Marked In Transit — reminder snoozed until ${res.nextDate}`);
      router.refresh();
    }
  }

  function openOutcomeDialog(order: Order, outcome: 'rto' | 'customer_return') {
    const mp = mpMap.get(order.marketplace_id);
    const defaultCost =
      outcome === 'rto'
        ? Number(mp?.default_rto_fee ?? 0)
        : Number(mp?.default_return_shipping_fee ?? 0);
    setReverseCost(String(defaultCost));
    setCondition('good_resellable');
    setNotes('');
    setOutcomeTarget({ order, outcome });
  }

  async function handleConfirmOutcome(e: React.FormEvent) {
    e.preventDefault();
    if (!outcomeTarget) return;
    setSavingReturn(true);
    const res = await markOrderReturnOutcomeAction({
      order_id: outcomeTarget.order.id,
      outcome: outcomeTarget.outcome,
      reverse_charge_cost: Number(reverseCost || 0),
      product_condition: condition,
      notes,
    });
    setSavingReturn(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success(
      outcomeTarget.outcome === 'rto'
        ? 'Order marked RTO'
        : `Customer Return logged with ₹${reverseCost} reverse charge`
    );
    setOutcomeTarget(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <KpiCard
          title="Due Check (4+ Days)"
          value={String(counts.due)}
          subtitle="Need Yes / No check"
          tone={counts.due > 0 ? 'pending' : 'profit'}
        />
        <KpiCard title="In Transit (Snoozed)" value={String(counts.snoozed)} tone="sales" />
        <KpiCard title="Total Pending Orders" value={String(counts.all)} />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'due' | 'all' | 'snoozed')}>
        <TabsList>
          <TabsTrigger value="due">Due Now 4+ Days ({counts.due})</TabsTrigger>
          <TabsTrigger value="all">All Open Orders ({counts.all})</TabsTrigger>
          <TabsTrigger value="snoozed">In Transit Snoozed ({counts.snoozed})</TabsTrigger>
        </TabsList>
      </Tabs>

      {groupedByLocation.length === 0 ? (
        <EmptyState
          icon={<PackageCheck className="h-6 w-6" />}
          title={
            tab === 'due'
              ? 'No orders 4+ days old waiting for delivery check!'
              : 'No pending orders in this view'
          }
          description={
            tab === 'due'
              ? 'Orders older than 4 days will appear here stacked by location so you can confirm Delivered, In Transit, RTO, or Customer Return.'
              : 'All orders are settled or delivered.'
          }
          actionLabel={tab === 'due' && counts.all > 0 ? 'View All Open Orders' : 'Upload Label PDF'}
          actionHref={tab === 'due' && counts.all > 0 ? undefined : '/orders/import-labels'}
          onAction={tab === 'due' && counts.all > 0 ? () => setTab('all') : undefined}
        />
      ) : (
        <div className="space-y-5">
          {groupedByLocation.map(([location, entries]) => (
            <Card key={location} className="overflow-hidden">
              <CardHeader className="bg-gradient-to-r from-indigo-50/80 via-blue-50/70 to-slate-50 border-b border-slate-200/80 py-3.5 px-4 flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <div className="h-7 w-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <span>{location}</span>
                </CardTitle>
                <Badge variant="sales">{entries.length} Order(s)</Badge>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 space-y-3">
                {entries.map(({ order, daysOld, items }) => {
                  const isBusy = busyOrderId === order.id;
                  const totalValue = items.reduce(
                    (s, i) =>
                      s + Number(i.selling_price) * Number(i.quantity) - Number(i.discount || 0),
                    0
                  );

                  return (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/orders/${order.id}`}
                              className="font-mono text-sm font-bold text-blue-600 hover:underline"
                            >
                              {order.marketplace_order_id}
                            </Link>
                            <Badge variant={daysOld >= 4 ? 'pending' : 'outline'}>
                              {daysOld} day(s) old
                            </Badge>
                            <Badge variant="secondary">{order.marketplace_name}</Badge>
                          </div>

                          <p className="text-sm font-medium text-slate-900">
                            {order.customer_name ? `${order.customer_name} · ` : ''}
                            {items.map((i) => `${i.product_name} (${i.sku} × ${i.quantity})`).join(', ')}
                          </p>

                          <p className="text-xs text-slate-500">
                            Ordered: {formatDateIN(order.order_date)} · Value:{' '}
                            <strong className="text-slate-800">{formatINR(totalValue)}</strong>
                            {order.courier ? ` · ${order.courier}` : ''}
                            {order.awb ? ` (${order.awb})` : ''}
                          </p>
                          {order.shipping_address && (
                            <p className="text-xs text-slate-400 truncate">
                              {order.shipping_address}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="border-t border-slate-100 pt-3">
                        <p className="text-xs font-semibold text-slate-600 mb-2">
                          Will this order deliver / did it deliver?
                        </p>
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                          <Button
                            variant="success"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleYesDelivered(order.id)}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            Yes, Delivered
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleStillInTransit(order.id)}
                          >
                            <Clock className="h-3.5 w-3.5 text-blue-600" />
                            No · In Transit
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => openOutcomeDialog(order, 'rto')}
                          >
                            <Truck className="h-3.5 w-3.5 text-amber-600" />
                            No · RTO
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => openOutcomeDialog(order, 'customer_return')}
                          >
                            <RotateCcw className="h-3.5 w-3.5 text-red-600" />
                            No · Customer Return
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* RTO / Customer Return Reverse Charge Dialog */}
      <Dialog
        open={Boolean(outcomeTarget)}
        onOpenChange={(open) => !open && setOutcomeTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {outcomeTarget?.outcome === 'rto'
                ? `Mark Order ${outcomeTarget.order.marketplace_order_id} as RTO`
                : `Customer Return — ${outcomeTarget?.order.marketplace_order_id}`}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleConfirmOutcome} className="space-y-4">
            <div className="space-y-1.5">
              <Label>
                {outcomeTarget?.outcome === 'rto'
                  ? 'RTO Return Charge (₹, enter 0 if free)'
                  : 'Reverse Shipping / Return Charge Cost (₹) *'}
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={reverseCost}
                onChange={(e) => setReverseCost(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">
                This charge is deducted once in your Profit & Loss statement.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Returned Product Condition</Label>
              <Select
                value={condition}
                onValueChange={(v) => setCondition(v as ProductCondition)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="good_resellable">
                    Good / Resellable (Restores sellable stock)
                  </SelectItem>
                  <SelectItem value="under_inspection">
                    Not Received Yet / Under Inspection
                  </SelectItem>
                  <SelectItem value="damaged">Damaged (Moves to Damaged stock)</SelectItem>
                  <SelectItem value="wrong_product">Wrong Product Received</SelectItem>
                  <SelectItem value="empty_box">Empty Box / Missing</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Notes (Optional)</Label>
              <Input
                placeholder="Reason or courier remark..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOutcomeTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={savingReturn}>
                {savingReturn && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm {outcomeTarget?.outcome === 'rto' ? 'RTO' : 'Customer Return'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

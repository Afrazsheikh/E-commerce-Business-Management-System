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
  User,
  Package,
  Calendar,
  Search,
  Copy,
  ChevronDown,
  ChevronUp,
  ExternalLink,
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
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DelhiveryQuickLookupCard,
  TrackAwbButton,
} from '@/components/orders/delhivery-tracker';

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
  const [searchQuery, setSearchQuery] = useState('');
  const [mpFilter, setMpFilter] = useState('all');
  const [collapsedLocations, setCollapsedLocations] = useState<Record<string, boolean>>({});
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
      const cityState =
        [o.shipping_city, o.shipping_state].filter(Boolean).join(', ') ||
        'Location Not Specified';
      const pincode = o.shipping_pincode || '';
      const locationKey = [cityState, pincode].filter(Boolean).join(' — ');

      return {
        order: o,
        daysOld,
        isSnoozed,
        isDue4Days,
        cityState,
        pincode,
        locationKey,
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
    const q = searchQuery.trim().toLowerCase();
    return enriched.filter((e) => {
      if (tab === 'due' && !e.isDue4Days) return false;
      if (tab === 'snoozed' && !e.isSnoozed) return false;
      if (mpFilter !== 'all' && e.order.marketplace_id !== mpFilter) return false;

      if (q) {
        const itemMatch = e.items.some(
          (i) =>
            i.product_name.toLowerCase().includes(q) ||
            i.sku.toLowerCase().includes(q)
        );
        return (
          (e.order.customer_name || '').toLowerCase().includes(q) ||
          e.order.marketplace_order_id.toLowerCase().includes(q) ||
          (e.order.awb || '').toLowerCase().includes(q) ||
          (e.order.courier || '').toLowerCase().includes(q) ||
          e.locationKey.toLowerCase().includes(q) ||
          itemMatch
        );
      }
      return true;
    });
  }, [enriched, tab, mpFilter, searchQuery]);

  // Group stack by Location
  const groupedByLocation = useMemo(() => {
    const groups = new Map<
      string,
      { cityState: string; pincode: string; entries: typeof visibleList }
    >();
    for (const entry of visibleList) {
      const existing = groups.get(entry.locationKey);
      if (existing) {
        existing.entries.push(entry);
      } else {
        groups.set(entry.locationKey, {
          cityState: entry.cityState,
          pincode: entry.pincode,
          entries: [entry],
        });
      }
    }
    return Array.from(groups.entries()).sort((a, b) => b[1].entries.length - a[1].entries.length);
  }, [visibleList]);

  function toggleLocationCollapse(locationKey: string) {
    setCollapsedLocations((prev) => ({
      ...prev,
      [locationKey]: !prev[locationKey],
    }));
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Unable to copy');
    }
  }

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
    <div className="space-y-4 sm:space-y-5">
      {/* Mobile Compact Summary Strip */}
      <div className="grid grid-cols-3 divide-x divide-slate-200/80 rounded-2xl border border-slate-200/90 bg-white shadow-xs sm:hidden">
        <div className="p-3 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">
            Due 4d+
          </p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{counts.due}</p>
        </div>
        <div className="p-3 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">
            In Transit
          </p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{counts.snoozed}</p>
        </div>
        <div className="p-3 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            All Open
          </p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{counts.all}</p>
        </div>
      </div>

      {/* Desktop KPI Cards */}
      <div className="hidden sm:grid sm:grid-cols-3 gap-3">
        <KpiCard
          title="Due Check (4+ Days)"
          value={String(counts.due)}
          subtitle="Need Yes / No check"
          tone={counts.due > 0 ? 'pending' : 'profit'}
        />
        <KpiCard title="In Transit (Snoozed)" value={String(counts.snoozed)} tone="sales" />
        <KpiCard title="Total Pending Orders" value={String(counts.all)} />
      </div>

      {/* Quick Delhivery AWB Tracker */}
      <DelhiveryQuickLookupCard />

      {/* Filter & Navigation Bar */}
      <div className="space-y-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as 'due' | 'all' | 'snoozed')}>
          <TabsList className="grid w-full grid-cols-3 h-auto p-1 rounded-xl bg-slate-100">
            <TabsTrigger value="due" className="text-xs sm:text-sm py-2 px-1.5 sm:px-3">
              <span>Due 4d+</span>
              <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                {counts.due}
              </span>
            </TabsTrigger>
            <TabsTrigger value="all" className="text-xs sm:text-sm py-2 px-1.5 sm:px-3">
              <span>All Open</span>
              <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                {counts.all}
              </span>
            </TabsTrigger>
            <TabsTrigger value="snoozed" className="text-xs sm:text-sm py-2 px-1.5 sm:px-3">
              <span>In Transit</span>
              <span className="ml-1.5 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                {counts.snoozed}
              </span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customer, Order ID, product, SKU, city, AWB..."
              className="pl-9 bg-white"
            />
          </div>
          <Select value={mpFilter} onValueChange={setMpFilter}>
            <SelectTrigger className="w-full sm:w-44 bg-white">
              <SelectValue placeholder="All Marketplaces" />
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
      </div>

      {groupedByLocation.length === 0 ? (
        <EmptyState
          icon={<PackageCheck className="h-6 w-6" />}
          title={
            searchQuery || mpFilter !== 'all'
              ? 'No orders match your search'
              : tab === 'due'
                ? 'No orders 4+ days old waiting for delivery check!'
                : 'No pending orders in this view'
          }
          description={
            searchQuery || mpFilter !== 'all'
              ? 'Try clearing the search box or switching marketplace filter.'
              : tab === 'due'
                ? 'Orders older than 4 days will appear here stacked by location so you can confirm Delivered, In Transit, RTO, or Customer Return.'
                : 'All orders are settled or delivered.'
          }
          actionLabel={tab === 'due' && counts.all > 0 ? 'View All Open Orders' : 'Bulk Upload Label PDF'}
          actionHref={tab === 'due' && counts.all > 0 ? undefined : '/orders/import-labels'}
          onAction={tab === 'due' && counts.all > 0 ? () => setTab('all') : undefined}
        />
      ) : (
        <div className="space-y-4">
          {groupedByLocation.map(([locationKey, group]) => {
            const isCollapsed = Boolean(collapsedLocations[locationKey]);

            return (
              <Card key={locationKey} className="overflow-hidden border-slate-200/90 shadow-xs">
                <CardHeader
                  onClick={() => toggleLocationCollapse(locationKey)}
                  className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white py-3 px-3.5 sm:px-4 cursor-pointer select-none"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-white/15 border border-white/15 flex items-center justify-center shrink-0">
                        <MapPin className="h-4 w-4 text-indigo-200" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm sm:text-base font-semibold leading-tight truncate">
                          {group.cityState}
                        </h2>
                        {group.pincode && (
                          <p className="text-[11px] font-mono text-indigo-200/90">
                            PIN: {group.pincode}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white">
                        {group.entries.length} {group.entries.length === 1 ? 'Order' : 'Orders'}
                      </span>
                      {isCollapsed ? (
                        <ChevronDown className="h-4 w-4 text-slate-300" />
                      ) : (
                        <ChevronUp className="h-4 w-4 text-slate-300" />
                      )}
                    </div>
                  </div>
                </CardHeader>

                {!isCollapsed && (
                  <CardContent className="p-2.5 sm:p-4 space-y-3 bg-slate-50/50">
                    {group.entries.map(({ order, daysOld, isSnoozed, items }) => {
                      const isBusy = busyOrderId === order.id;
                      const totalValue = items.reduce(
                        (s, i) =>
                          s +
                          Number(i.selling_price) * Number(i.quantity) -
                          Number(i.discount || 0),
                        0
                      );

                      return (
                        <div
                          key={order.id}
                          className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden"
                        >
                          {/* Top Strip: Status Tags & Order Value */}
                          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-100">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={daysOld >= 4 ? 'pending' : 'outline'}>
                                {daysOld}d old
                              </Badge>
                              <Badge variant="sales">{order.marketplace_name}</Badge>
                              {order.payment_mode && order.payment_mode !== 'UNKNOWN' && (
                                <Badge
                                  variant={order.payment_mode === 'COD' ? 'pending' : 'profit'}
                                >
                                  {order.payment_mode}
                                </Badge>
                              )}
                              {isSnoozed && (
                                <Badge variant="outline" className="text-blue-700 border-blue-200 bg-blue-50">
                                  Snoozed
                                </Badge>
                              )}
                            </div>
                            <span className="text-sm sm:text-base font-bold text-slate-900 tabular-nums shrink-0">
                              {formatINR(totalValue)}
                            </span>
                          </div>

                          {/* Card Body: Clear Labeled Sections */}
                          <div className="p-3.5 space-y-3">
                            {/* Customer Name & Order ID */}
                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <User className="h-4 w-4 text-indigo-600 shrink-0" />
                                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                    Customer
                                  </span>
                                </div>
                                <p className="text-base font-bold text-slate-900 leading-snug break-words">
                                  {order.customer_name || 'Customer Name Not on Label'}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                                <Link
                                  href={`/orders/${order.id}`}
                                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 hover:bg-slate-200/80 px-2 py-1 font-mono text-xs font-semibold text-slate-800 transition-colors"
                                >
                                  <span>#{order.marketplace_order_id}</span>
                                  <ExternalLink className="h-3 w-3 text-slate-500" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => copyText(order.marketplace_order_id, 'Order ID')}
                                  className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                                  aria-label="Copy Order ID"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            </div>

                            {/* Ordered Products Box */}
                            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 space-y-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                <Package className="h-3.5 w-3.5 text-slate-500" />
                                <span>Ordered Item(s)</span>
                              </div>
                              {items.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex flex-col gap-1 border-t border-slate-200/60 first:border-t-0 pt-1.5 first:pt-0"
                                >
                                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                                    {item.product_name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                                      SKU: {item.sku}
                                    </span>
                                    <span className="rounded bg-indigo-50 border border-indigo-200/70 px-1.5 py-0.5 font-semibold text-[11px] text-indigo-700">
                                      Qty: {item.quantity}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Key Metadata Grid: Date, Courier/AWB, Address */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              <div className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/40 px-2.5 py-2">
                                <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                                <div>
                                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                    Order Date
                                  </span>
                                  <span className="font-medium text-slate-800">
                                    {formatDateIN(order.order_date)}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/40 px-2.5 py-2">
                                <div className="flex items-start gap-2 min-w-0">
                                  <Truck className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                                  <div className="min-w-0">
                                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                      Courier / AWB
                                    </span>
                                    <span className="font-medium text-slate-800 break-all">
                                      {order.courier || 'Not assigned'}
                                      {order.awb ? ` · ${order.awb}` : ''}
                                    </span>
                                  </div>
                                </div>
                                {order.awb && (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <TrackAwbButton awb={order.awb} courier={order.courier} />
                                    <button
                                      type="button"
                                      onClick={() => copyText(order.awb || '', 'AWB')}
                                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                      aria-label="Copy AWB"
                                    >
                                      <Copy className="h-3 w-3" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            {order.live_tracking_status && (
                              <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/70 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-indigo-900">
                                  Live Status: {order.live_tracking_status}
                                </span>
                                {order.live_tracking_location && (
                                  <span className="text-indigo-700">
                                    {order.live_tracking_location}
                                  </span>
                                )}
                              </div>
                            )}

                            {order.shipping_address && (
                              <div className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/40 px-2.5 py-2 text-xs">
                                <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                    Delivery Address
                                  </span>
                                  <p className="text-slate-700 leading-relaxed break-words">
                                    {order.shipping_address}
                                  </p>
                                </div>
                              </div>
                            )}

                            {/* Action Section: Primary Delivered CTA + 3 Secondary Actions */}
                            <div className="border-t border-slate-100 pt-3 space-y-2">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                Did this order deliver?
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-[1.35fr_1fr_1fr_1fr] gap-2">
                                <Button
                                  variant="success"
                                  size="sm"
                                  className="h-10 sm:h-9 font-semibold"
                                  disabled={isBusy}
                                  onClick={() => handleYesDelivered(order.id)}
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="h-4 w-4" />
                                  )}
                                  Yes, Delivered
                                </Button>

                                <div className="grid grid-cols-3 sm:contents gap-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9 border-blue-200 bg-blue-50/50 text-blue-700 hover:bg-blue-100/70 hover:text-blue-800 px-2"
                                    disabled={isBusy}
                                    onClick={() => handleStillInTransit(order.id)}
                                  >
                                    <Clock className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">In Transit</span>
                                  </Button>

                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9 border-amber-200 bg-amber-50/50 text-amber-800 hover:bg-amber-100/70 hover:text-amber-900 px-2"
                                    disabled={isBusy}
                                    onClick={() => openOutcomeDialog(order, 'rto')}
                                  >
                                    <Truck className="h-3.5 w-3.5 shrink-0" />
                                    <span>RTO</span>
                                  </Button>

                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9 border-rose-200 bg-rose-50/50 text-rose-700 hover:bg-rose-100/70 hover:text-rose-800 px-2"
                                    disabled={isBusy}
                                    onClick={() => openOutcomeDialog(order, 'customer_return')}
                                  >
                                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                    <span>Return</span>
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                )}
              </Card>
            );
          })}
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
                This charge is deducted once in your Profit &amp; Loss statement.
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

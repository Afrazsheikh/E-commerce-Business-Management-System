'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Truck,
  MapPin,
  Package,
  Clock,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import {
  syncOpenOrdersTrackingAction,
  trackDelhiveryAwbAction,
} from '@/lib/actions/delhivery';
import { getDelhiveryTrackUrl } from '@/lib/tracking/delhivery';
import type { Order } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

function getStepIndex(order: Order): { step: number; isRtoOrReturn: boolean } {
  if (order.order_status === 'rto' || order.order_status === 'customer_returned') {
    return { step: 3, isRtoOrReturn: true };
  }
  const milestone = (order.live_tracking_milestone || '').toLowerCase();
  if (order.order_status === 'delivered' || milestone === 'delivered') {
    return { step: 4, isRtoOrReturn: false };
  }
  if (milestone === 'rto') {
    return { step: 3, isRtoOrReturn: true };
  }
  if (milestone === 'in_transit' || order.order_status === 'shipped') {
    return { step: 3, isRtoOrReturn: false };
  }
  if (order.order_status === 'packed' || order.order_status === 'confirmed' || milestone === 'manifested') {
    return { step: 2, isRtoOrReturn: false };
  }
  return { step: 1, isRtoOrReturn: false };
}

function getCourierTrackHref(order: Order): string | null {
  const awb = (order.awb || '').trim();
  if (!awb) return null;
  const courier = (order.courier || '').toLowerCase();
  if (!courier || courier.includes('delhivery')) {
    return getDelhiveryTrackUrl(awb);
  }
  if (courier.includes('xpressbees')) return 'https://www.xpressbees.com/track';
  if (courier.includes('shadowfax')) return 'https://tracker.shadowfax.in';
  if (courier.includes('ekart')) return 'https://www.ekartlogistics.com';
  if (courier.includes('dtdc')) return 'https://www.dtdc.in/tracking.asp';
  if (courier.includes('valmo')) return 'https://www.valmo.in';
  return getDelhiveryTrackUrl(awb);
}

/**
 * Automatically fetches fresh live tracking scans in the background on page load
 * when a tracking API token is configured and stale orders exist (no button press needed).
 */
export function AutoBackgroundTrackingRunner({
  enabled,
  singleOrder,
}: {
  enabled: boolean;
  singleOrder?: { awb: string; courier?: string; updatedAt?: string };
}) {
  const router = useRouter();
  const ranRef = useRef(false);

  useEffect(() => {
    if (!enabled || ranRef.current) return;
    ranRef.current = true;

    let cancelled = false;

    async function run() {
      if (singleOrder) {
        if (!singleOrder.awb.trim()) return;
        const staleMs = 60 * 60_000;
        const lastTs = singleOrder.updatedAt ? Date.parse(singleOrder.updatedAt) : 0;
        if (lastTs && Date.now() - lastTs < staleMs) return;

        const res = await trackDelhiveryAwbAction(singleOrder.awb, singleOrder.courier);
        if (!cancelled && res.data) {
          router.refresh();
        }
        return;
      }

      const res = await syncOpenOrdersTrackingAction({
        onlyStaleMinutes: 120,
        limit: 15,
      });
      if (!cancelled && (res.syncedCount > 0 || res.autoDeliveredCount > 0)) {
        router.refresh();
      }
    }

    void run();

    return () => {
      cancelled = true;
    };
  }, [enabled, router, singleOrder]);

  return null;
}

/**
 * Compact, directly visible parcel progress stepper & live scan status for order cards.
 */
export function ParcelTrackingStrip({ order }: { order: Order }) {
  const { step, isRtoOrReturn } = getStepIndex(order);
  const trackHref = getCourierTrackHref(order);
  const scans = order.live_tracking_scans || [];
  const latestScan = scans[0];
  const steps = ['Ordered', 'Packed', isRtoOrReturn ? 'RTO / Return' : 'In Transit', 'Delivered'];

  return (
    <div className="rounded-lg border border-indigo-200/70 bg-gradient-to-br from-indigo-50/50 via-white to-slate-50/70 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {isRtoOrReturn ? (
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          ) : step >= 4 ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          ) : (
            <Truck className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          )}
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
            {order.live_tracking_status
              ? `Live: ${order.live_tracking_status}`
              : step >= 4
                ? 'Delivered'
                : step === 3
                  ? isRtoOrReturn
                    ? 'Return / RTO'
                    : 'Shipped / In Transit'
                  : step === 2
                    ? 'Packed / Ready to Ship'
                    : 'Order Placed'}
          </span>
        </div>

        {trackHref && order.awb && (
          <a
            href={trackHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
          >
            <span>{order.courier || 'Delhivery'} Live Page</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {/* 4-Step Visual Progress Bar */}
      <div className="grid grid-cols-4 gap-1">
        {steps.map((label, idx) => {
          const active = idx + 1 <= step;
          const barColor =
            isRtoOrReturn && idx + 1 === 3
              ? 'bg-amber-500'
              : step >= 4
                ? 'bg-emerald-500'
                : active
                  ? 'bg-indigo-600'
                  : 'bg-slate-200';
          return (
            <div key={label} className="space-y-1">
              <div className={`h-1.5 w-full rounded-full ${barColor}`} />
              <p
                className={`text-[10px] leading-none truncate ${
                  active ? 'font-semibold text-slate-800' : 'text-slate-400'
                }`}
              >
                {label}
              </p>
            </div>
          );
        })}
      </div>

      {/* Latest Live Scan & Location Details (shown automatically whenever synced) */}
      {(order.live_tracking_location || latestScan) && (
        <div className="border-t border-indigo-100 pt-1.5 space-y-1 text-[11px] text-slate-600">
          {order.live_tracking_location && (
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3 w-3 text-indigo-500 shrink-0" />
              <span className="font-medium text-slate-800">
                {order.live_tracking_location}
              </span>
              {latestScan?.time && (
                <span className="text-slate-400 ml-auto font-mono text-[10px]">
                  {latestScan.time.slice(0, 16).replace('T', ' ')}
                </span>
              )}
            </div>
          )}
          {scans.slice(0, 2).map((sc, idx) => (
            <div key={`${sc.time}-${idx}`} className="flex items-start gap-1.5 text-[11px] text-slate-500">
              <Clock className="h-3 w-3 text-slate-400 shrink-0 mt-0.5" />
              <span className="truncate">
                <strong className="text-slate-700">{sc.status}</strong>
                {sc.location ? ` · ${sc.location}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Full inline tracking timeline card displayed automatically inside /orders/[id].
 */
export function LiveParcelTimelineCard({
  order,
  hasTrackingApi,
}: {
  order: Order;
  hasTrackingApi: boolean;
}) {
  const scans = order.live_tracking_scans || [];
  const trackHref = getCourierTrackHref(order);

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-indigo-600" />
          <CardTitle>Live Parcel Tracking</CardTitle>
        </div>
        {order.live_tracking_status && (
          <Badge
            variant={
              order.live_tracking_milestone === 'delivered'
                ? 'profit'
                : order.live_tracking_milestone === 'rto'
                  ? 'loss'
                  : 'sales'
            }
          >
            {order.live_tracking_status}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <AutoBackgroundTrackingRunner
          enabled={
            hasTrackingApi &&
            Boolean(order.awb) &&
            ['new', 'confirmed', 'packed', 'shipped'].includes(order.order_status)
          }
          singleOrder={
            order.awb
              ? {
                  awb: order.awb,
                  courier: order.courier,
                  updatedAt: order.live_tracking_updated_at,
                }
              : undefined
          }
        />

        <ParcelTrackingStrip order={order} />

        {scans.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Recent Courier Checkpoints ({scans.length})
            </p>
            <div className="space-y-2">
              {scans.map((sc, idx) => (
                <div
                  key={`${sc.time}-${idx}`}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{sc.status}</p>
                    {sc.detail && <p className="text-slate-600">{sc.detail}</p>}
                  </div>
                  <div className="sm:text-right text-[11px] text-slate-500">
                    {sc.location && <p className="font-medium">{sc.location}</p>}
                    {sc.time && <p className="font-mono text-slate-400">{sc.time}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {order.awb
                ? 'No cached courier scan timeline yet for this AWB.'
                : 'No AWB number recorded on this order yet.'}
            </span>
            {trackHref && order.awb && (
              <a
                href={trackHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
              >
                Open Live Status on {order.courier || 'Delhivery'} ↗
              </a>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

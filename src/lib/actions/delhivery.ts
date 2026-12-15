'use server';

import { revalidatePath } from 'next/cache';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { transitionOrderStatusTx } from '@/lib/mongodb/transactions';
import {
  getDelhiveryTrackUrl,
  parseDelhiveryApiResponse,
  type DelhiveryTrackingSummary,
} from '@/lib/tracking/delhivery';
import { mapCourierNameToShip24Code, parseShip24ApiResponse } from '@/lib/tracking/ship24';
import type { BusinessProfile, Order } from '@/types/database';

export interface DelhiveryTrackActionResult {
  hasToken: boolean;
  provider?: 'delhivery' | 'ship24';
  trackUrl: string;
  data?: DelhiveryTrackingSummary;
  error?: string;
}

async function fetchFromDelhivery(awb: string, token: string) {
  const endpoint = `https://track.delhivery.com/api/v1/packages/json/?waybill=${encodeURIComponent(
    awb
  )}`;
  const res = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Authorization: `Token ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    return { error: `Delhivery API returned HTTP ${res.status}.` };
  }
  const json = await res.json();
  return parseDelhiveryApiResponse(awb, json);
}

async function fetchFromShip24(awb: string, apiKey: string, courierHint?: string) {
  const body: Record<string, unknown> = {
    trackingNumber: awb,
    originCountryCode: 'IN',
    destinationCountryCode: 'IN',
  };
  const codes = mapCourierNameToShip24Code(courierHint);
  if (codes) body.courierCode = codes;

  const res = await fetch('https://api.ship24.com/public/v1/trackers/track', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!res.ok) {
    return { error: `Ship24 API returned HTTP ${res.status}. Verify your Ship24 API key.` };
  }
  const json = await res.json();
  return parseShip24ApiResponse(awb, json);
}

export async function trackDelhiveryAwbAction(
  rawAwb: string,
  courierHint?: string
): Promise<DelhiveryTrackActionResult> {
  const awb = rawAwb.trim();
  const trackUrl = getDelhiveryTrackUrl(awb);

  if (!awb) {
    return { hasToken: false, trackUrl, error: 'Please enter a valid AWB / tracking number.' };
  }

  const { db, user } = await requireAuthenticatedUser();
  if (!user) {
    return { hasToken: false, trackUrl, error: 'Unauthorized' };
  }

  const profile = await db
    .collection<BusinessProfile>('profiles')
    .findOne(
      { id: user.id },
      { projection: { _id: 0, delhivery_api_token: 1, ship24_api_key: 1 } }
    );

  const delhiveryToken =
    profile?.delhivery_api_token?.trim() || process.env.DELHIVERY_API_TOKEN?.trim() || '';
  const ship24Key =
    profile?.ship24_api_key?.trim() || process.env.SHIP24_API_KEY?.trim() || '';

  if (!delhiveryToken && !ship24Key) {
    return {
      hasToken: false,
      trackUrl,
      error:
        'No tracking API token configured yet. Use "Track on Delhivery.com" above, or add a Ship24 API key (for Meesho/Flipkart AWBs) in Business Settings.',
    };
  }

  let lastError = '';

  // 1. Try Delhivery direct API if configured and courier isn't explicitly non-Delhivery
  if (
    delhiveryToken &&
    (!courierHint || /delhivery/i.test(courierHint))
  ) {
    try {
      const parsed = await fetchFromDelhivery(awb, delhiveryToken);
      if (parsed.data) {
        await db.collection('orders').updateMany(
          { owner_id: user.id, awb },
          {
            $set: {
              live_tracking_status: parsed.data.currentStatus,
              live_tracking_milestone: parsed.data.category,
              live_tracking_location: parsed.data.statusLocation || '',
              live_tracking_courier: 'Delhivery',
              live_tracking_scans: parsed.data.scans.slice(0, 6),
              live_tracking_updated_at: new Date().toISOString(),
            },
          }
        );
        return { hasToken: true, provider: 'delhivery', trackUrl, data: parsed.data };
      }
      if (parsed.error) lastError = parsed.error;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Delhivery request failed';
    }
  }

  // 2. Fall back to Ship24 Universal API (supports Meesho/Flipkart cross-account AWBs across couriers)
  if (ship24Key) {
    try {
      const s24 = await fetchFromShip24(awb, ship24Key, courierHint);
      if (s24.data) {
        await db.collection('orders').updateMany(
          { owner_id: user.id, awb },
          {
            $set: {
              live_tracking_status: s24.data.currentStatus,
              live_tracking_milestone: s24.data.category,
              live_tracking_location: s24.data.statusLocation || '',
              live_tracking_courier: courierHint || 'Ship24',
              live_tracking_scans: s24.data.scans.slice(0, 6),
              live_tracking_updated_at: new Date().toISOString(),
            },
          }
        );
        return { hasToken: true, provider: 'ship24', trackUrl, data: s24.data };
      }
      if (s24.error) lastError = s24.error;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Ship24 request failed';
    }
  }

  return {
    hasToken: true,
    trackUrl,
    error:
      lastError ||
      'Unable to fetch tracking details from configured courier APIs. Use Track on Delhivery.com.',
  };
}

/**
 * Syncs open orders that have an AWB number directly from Delhivery / Ship24 API,
 * saving live checkpoint status onto each order and auto-marking Confirmed Delivered orders.
 */
export async function syncOpenOrdersTrackingAction(options?: {
  onlyStaleMinutes?: number;
  limit?: number;
}): Promise<{
  syncedCount: number;
  autoDeliveredCount: number;
  skippedCount: number;
  error?: string;
}> {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) {
    return { syncedCount: 0, autoDeliveredCount: 0, skippedCount: 0, error: 'Unauthorized' };
  }

  const profile = await db
    .collection<BusinessProfile>('profiles')
    .findOne(
      { id: user.id },
      { projection: { _id: 0, delhivery_api_token: 1, ship24_api_key: 1 } }
    );

  const delhiveryToken =
    profile?.delhivery_api_token?.trim() || process.env.DELHIVERY_API_TOKEN?.trim() || '';
  const ship24Key =
    profile?.ship24_api_key?.trim() || process.env.SHIP24_API_KEY?.trim() || '';

  if (!delhiveryToken && !ship24Key) {
    return {
      syncedCount: 0,
      autoDeliveredCount: 0,
      skippedCount: 0,
      error:
        'Add a Ship24 API key (recommended for Meesho/Flipkart AWBs) or Delhivery API token in Settings → Business Settings first.',
    };
  }

  const filter: Record<string, unknown> = {
    owner_id: user.id,
    is_deleted: { $ne: true },
    order_status: { $in: ['new', 'confirmed', 'packed', 'shipped'] },
    awb: { $exists: true, $nin: ['', null] as unknown as string[] },
  };

  if (options?.onlyStaleMinutes && options.onlyStaleMinutes > 0) {
    const cutoffIso = new Date(Date.now() - options.onlyStaleMinutes * 60_000).toISOString();
    filter.$or = [
      { live_tracking_updated_at: { $exists: false } },
      { live_tracking_updated_at: null },
      { live_tracking_updated_at: { $lt: cutoffIso } },
    ];
  }

  const openOrders = await db
    .collection<Order>('orders')
    .find(filter)
    .sort({ order_date: 1 })
    .limit(options?.limit ?? 20)
    .toArray();

  if (openOrders.length === 0) {
    return {
      syncedCount: 0,
      autoDeliveredCount: 0,
      skippedCount: 0,
    };
  }

  let syncedCount = 0;
  let autoDeliveredCount = 0;
  let skippedCount = 0;
  const now = new Date().toISOString();

  for (const ord of openOrders) {
    const awb = (ord.awb || '').trim();
    if (!awb) continue;

    let summary: DelhiveryTrackingSummary | undefined;

    if (delhiveryToken && (!ord.courier || /delhivery/i.test(ord.courier))) {
      try {
        const res = await fetchFromDelhivery(awb, delhiveryToken);
        if (res.data) summary = res.data;
      } catch {
        // Fall through to Ship24
      }
    }

    if (!summary && ship24Key) {
      try {
        const res = await fetchFromShip24(awb, ship24Key, ord.courier);
        if (res.data) summary = res.data;
      } catch {
        // Skip order
      }
    }

    if (!summary) {
      skippedCount += 1;
      continue;
    }

    syncedCount += 1;
    await db.collection('orders').updateOne(
      { id: ord.id, owner_id: user.id },
      {
        $set: {
          live_tracking_status: summary.currentStatus,
          live_tracking_milestone: summary.category,
          live_tracking_location: summary.statusLocation || '',
          live_tracking_courier: ord.courier || 'Auto-Sync',
          live_tracking_scans: summary.scans.slice(0, 6),
          live_tracking_updated_at: now,
          updated_at: now,
        },
      }
    );

    if (summary.category === 'delivered') {
      try {
        await transitionOrderStatusTx(user.id, ord.id, 'delivered');
        autoDeliveredCount += 1;
      } catch {
        // Keep live_tracking status even if stock prevented auto-delivery transition
      }
    }
  }

  revalidatePath('/delivery-check');
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  revalidatePath('/inventory');
  revalidatePath('/profit-loss');

  return { syncedCount, autoDeliveredCount, skippedCount };
}

import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/lib/mongodb/client';
import { transitionOrderStatusTx } from '@/lib/mongodb/transactions';
import { parseShip24Node, type Ship24TrackingNode } from '@/lib/tracking/ship24';
import type { BusinessProfile, Order } from '@/types/database';

/**
 * Automated Ship24 Webhook Listener:
 * Receives live tracking push events directly from Ship24 and updates matching
 * orders in the seller's account automatically (including Delivered -> stock/P&L update).
 */
export async function POST(request: NextRequest) {
  const urlSecret = request.nextUrl.searchParams.get('secret')?.trim();
  const bearerHeader = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  const secret = urlSecret || bearerHeader;

  if (!secret) {
    return NextResponse.json({ error: 'Missing webhook secret' }, { status: 401 });
  }

  const db = await getDb();
  const profile = await db
    .collection<BusinessProfile>('profiles')
    .findOne({ ship24_webhook_secret: secret });

  if (!profile) {
    return NextResponse.json({ error: 'Invalid webhook secret' }, { status: 403 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const body = payload as {
    trackings?: Ship24TrackingNode[];
    data?: { trackings?: Ship24TrackingNode[] };
  };

  const trackings = body?.trackings || body?.data?.trackings || [];
  if (!Array.isArray(trackings) || trackings.length === 0) {
    return NextResponse.json({ ok: true, processed: 0 });
  }

  const now = new Date().toISOString();
  let updatedOrders = 0;
  let autoDelivered = 0;

  for (const node of trackings) {
    const awb = (node.tracker?.trackingNumber || node.trackingNumber || '').trim();
    if (!awb) continue;

    const summary = parseShip24Node(awb, node);
    const matchingOrders = await db
      .collection<Order>('orders')
      .find({
        owner_id: profile.id,
        is_deleted: { $ne: true },
        awb,
      })
      .toArray();

    for (const ord of matchingOrders) {
      await db.collection('orders').updateOne(
        { id: ord.id, owner_id: profile.id },
        {
          $set: {
            live_tracking_status: summary.currentStatus,
            live_tracking_milestone: summary.category,
            live_tracking_location: summary.statusLocation || '',
            live_tracking_courier: ord.courier || 'Ship24 Webhook',
            live_tracking_scans: summary.scans.slice(0, 6),
            live_tracking_updated_at: now,
            updated_at: now,
          },
        }
      );
      updatedOrders += 1;

      if (
        summary.category === 'delivered' &&
        ['new', 'confirmed', 'packed', 'shipped'].includes(ord.order_status)
      ) {
        try {
          await transitionOrderStatusTx(profile.id, ord.id, 'delivered');
          autoDelivered += 1;
        } catch {
          // Leave live_tracking fields updated if stock guard prevents transition
        }
      }
    }
  }

  return NextResponse.json({ ok: true, updatedOrders, autoDelivered });
}

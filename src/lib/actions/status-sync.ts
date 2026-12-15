'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { transitionOrderStatusTx } from '@/lib/mongodb/transactions';
import { round2 } from '@/lib/accounting/gst';
import { generateDocNumber } from '@/lib/utils';
import type { Marketplace, Order, OrderItem, OrderStatus, ReturnRecord } from '@/types/database';

export interface StatusSyncMatchInfo {
  orderId: string;
  marketplaceOrderId: string;
  marketplaceName: string;
  currentStatus: OrderStatus;
  customerName: string;
}

export async function previewStatusSyncMatchesAction(
  orderIds: string[]
): Promise<{ matches: Record<string, StatusSyncMatchInfo>; error?: string }> {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { matches: {}, error: 'Unauthorized' };
  if (orderIds.length === 0) return { matches: {} };

  const found = await db
    .collection<Order>('orders')
    .find(
      {
        owner_id: user.id,
        is_deleted: { $ne: true },
        marketplace_order_id: { $in: orderIds },
      },
      {
        projection: {
          _id: 0,
          id: 1,
          marketplace_order_id: 1,
          marketplace_name: 1,
          order_status: 1,
          customer_name: 1,
        },
      }
    )
    .toArray();

  const matches: Record<string, StatusSyncMatchInfo> = {};
  for (const o of found) {
    matches[o.marketplace_order_id.toUpperCase()] = {
      orderId: o.id,
      marketplaceOrderId: o.marketplace_order_id,
      marketplaceName: o.marketplace_name,
      currentStatus: o.order_status,
      customerName: o.customer_name || '',
    };
  }

  return { matches };
}

const syncRowSchema = z.object({
  order_id: z.string().min(1),
  target_status: z.enum(['delivered', 'shipped', 'cancelled', 'rto', 'customer_returned']),
  awb: z.string().optional().default(''),
  courier: z.string().optional().default(''),
  reverse_charge_cost: z.coerce.number().min(0).nullable().optional(),
  raw_status: z.string().optional().default(''),
});

const applySyncSchema = z.object({
  rows: z.array(syncRowSchema).min(1),
});

export async function applyBulkStatusSyncAction(input: z.infer<typeof applySyncSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = applySyncSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid status sync payload' };
  }

  const orderIds = Array.from(new Set(parsed.data.rows.map((r) => r.order_id)));
  const [orders, marketplaces, existingReturns] = await Promise.all([
    db
      .collection<Order>('orders')
      .find({ owner_id: user.id, id: { $in: orderIds }, is_deleted: { $ne: true } })
      .toArray(),
    db.collection<Marketplace>('marketplaces').find({ owner_id: user.id }).toArray(),
    db
      .collection<ReturnRecord>('returns')
      .find({ owner_id: user.id, order_id: { $in: orderIds } })
      .toArray(),
  ]);

  const orderMap = new Map(orders.map((o) => [o.id, o]));
  const mpMap = new Map(marketplaces.map((m) => [m.id, m]));
  const returnByOrder = new Set(existingReturns.map((r) => r.order_id));

  let updatedCount = 0;
  let returnCreatedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  for (const row of parsed.data.rows) {
    const ord = orderMap.get(row.order_id);
    if (!ord) {
      skippedCount += 1;
      continue;
    }

    // Update optional AWB / Courier / Live status tag if supplied
    const metaPatch: Record<string, unknown> = {
      live_tracking_status: row.raw_status || row.target_status,
      live_tracking_milestone: row.target_status,
      live_tracking_updated_at: now,
    };
    if (row.awb && !ord.awb) metaPatch.awb = row.awb;
    if (row.courier && !ord.courier) metaPatch.courier = row.courier;

    await db.collection('orders').updateOne(
      { id: ord.id, owner_id: user.id },
      { $set: metaPatch }
    );

    if (ord.order_status === row.target_status) {
      skippedCount += 1;
      continue;
    }

    if (row.target_status === 'rto' || row.target_status === 'customer_returned') {
      if (returnByOrder.has(ord.id)) {
        skippedCount += 1;
        continue;
      }

      const orderItems = await db
        .collection<OrderItem>('order_items')
        .find({ order_id: ord.id, owner_id: user.id })
        .toArray();
      if (orderItems.length === 0) {
        errors.push(`Order ${ord.marketplace_order_id}: No items found`);
        continue;
      }

      const mp = mpMap.get(ord.marketplace_id);
      const isRto = row.target_status === 'rto';
      const feeCost =
        row.reverse_charge_cost !== null && row.reverse_charge_cost !== undefined
          ? round2(row.reverse_charge_cost)
          : isRto
            ? round2(Number(mp?.default_rto_fee ?? 0))
            : round2(Number(mp?.default_return_shipping_fee ?? 0));

      const returnId = crypto.randomUUID();
      await db.collection('returns').insertOne({
        id: returnId,
        owner_id: user.id,
        return_number: generateDocNumber(isRto ? 'RTO' : 'RET'),
        order_id: ord.id,
        marketplace_id: ord.marketplace_id,
        return_date: today,
        return_type: isRto ? 'rto' : 'customer_return',
        return_reason: row.raw_status || 'Synced from marketplace order status report',
        return_shipping_fee: feeCost,
        other_marketplace_charges: 0,
        marketplace_fee_gst: 0,
        physical_received_date: null,
        inspection_status: 'pending',
        notes: 'Auto-synced via CSV/Excel status import (pending physical inspection)',
        created_at: now,
        updated_at: now,
      });

      await db.collection('return_items').insertMany(
        orderItems.map((oi) => ({
          id: crypto.randomUUID(),
          owner_id: user.id,
          return_id: returnId,
          order_item_id: oi.id,
          product_id: oi.product_id,
          sku: oi.sku,
          return_quantity: oi.quantity,
          refund_amount: isRto
            ? 0
            : round2(Number(oi.selling_price) * Number(oi.quantity) - Number(oi.discount || 0)),
          taxable_reversal: isRto ? 0 : round2(Number(oi.taxable_value || 0)),
          gst_reversal: isRto ? 0 : round2(Number(oi.gst_amount || 0)),
          product_cost_snapshot: round2(Number(oi.product_cost_snapshot || 0)),
          product_condition: 'under_inspection',
          wrong_item_description: '',
          inventory_processed: false,
          inspected_at: null,
          created_at: now,
        }))
      );

      await transitionOrderStatusTx(user.id, ord.id, row.target_status);
      returnByOrder.add(ord.id);
      returnCreatedCount += 1;
      updatedCount += 1;
      continue;
    }

    // Standard order transitions: shipped / delivered / cancelled
    try {
      await transitionOrderStatusTx(user.id, ord.id, row.target_status);
      updatedCount += 1;
    } catch (err) {
      errors.push(
        `Order ${ord.marketplace_order_id}: ${err instanceof Error ? err.message : 'Transition failed'}`
      );
    }
  }

  revalidatePath('/orders');
  revalidatePath('/delivery-check');
  revalidatePath('/returns');
  revalidatePath('/inventory');
  revalidatePath('/dashboard');
  revalidatePath('/profit-loss');

  return {
    success: true,
    updatedCount,
    returnCreatedCount,
    skippedCount,
    errors,
  };
}

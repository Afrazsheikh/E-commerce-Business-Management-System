'use server';

import { revalidatePath } from 'next/cache';
import { addDays, format } from 'date-fns';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import {
  processReturnInspectionTx,
  transitionOrderStatusTx,
} from '@/lib/mongodb/transactions';
import { round2 } from '@/lib/accounting/gst';
import { generateDocNumber } from '@/lib/utils';
import type { Order, OrderItem, ReturnRecord } from '@/types/database';

export async function markOrderDeliveredQuickAction(orderId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  try {
    await transitionOrderStatusTx(user.id, orderId, 'delivered');
    await db.collection('orders').updateOne(
      { id: orderId, owner_id: user.id },
      {
        $set: {
          last_delivery_check_at: new Date().toISOString(),
          next_reminder_date: null,
        },
      }
    );
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to mark delivered' };
  }

  revalidatePath('/delivery-check');
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  revalidatePath('/inventory');
  revalidatePath('/profit-loss');
  return { success: true };
}

export async function markOrderInTransitSnoozeAction(orderId: string, snoozeDays = 2) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const order = await db
    .collection<Order>('orders')
    .findOne({ id: orderId, owner_id: user.id });
  if (!order) return { error: 'Order not found' };

  if (['new', 'confirmed', 'packed'].includes(order.order_status)) {
    try {
      await transitionOrderStatusTx(user.id, orderId, 'shipped');
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Failed to move to In Transit' };
    }
  }

  const nextDate = format(addDays(new Date(), snoozeDays), 'yyyy-MM-dd');
  const now = new Date().toISOString();

  await db.collection('orders').updateOne(
    { id: orderId, owner_id: user.id },
    {
      $set: {
        last_delivery_check_at: now,
        next_reminder_date: nextDate,
        updated_at: now,
      },
    }
  );

  revalidatePath('/delivery-check');
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  return { success: true, nextDate };
}

const returnOutcomeSchema = z.object({
  order_id: z.string().min(1),
  outcome: z.enum(['rto', 'customer_return']),
  reverse_charge_cost: z.coerce.number().min(0).default(0),
  product_condition: z
    .enum([
      'good_resellable',
      'damaged',
      'wrong_product',
      'empty_box',
      'missing',
      'under_inspection',
    ])
    .default('good_resellable'),
  notes: z.string().optional().default(''),
});

export async function markOrderReturnOutcomeAction(
  input: z.infer<typeof returnOutcomeSchema>
) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = returnOutcomeSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid return data' };
  }

  const data = parsed.data;
  const [order, orderItems, existingReturn] = await Promise.all([
    db.collection<Order>('orders').findOne({ id: data.order_id, owner_id: user.id }),
    db
      .collection<OrderItem>('order_items')
      .find({ order_id: data.order_id, owner_id: user.id })
      .toArray(),
    db
      .collection<ReturnRecord>('returns')
      .findOne({ order_id: data.order_id, owner_id: user.id }),
  ]);

  if (!order) return { error: 'Order not found' };
  if (existingReturn) {
    return {
      error: `A return (${existingReturn.return_number}) already exists for this order.`,
    };
  }
  if (orderItems.length === 0) {
    return { error: 'Order has no items' };
  }

  const isRto = data.outcome === 'rto';
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const returnId = crypto.randomUUID();

  await db.collection('returns').insertOne({
    id: returnId,
    owner_id: user.id,
    return_number: generateDocNumber(isRto ? 'RTO' : 'RET'),
    order_id: order.id,
    marketplace_id: order.marketplace_id,
    return_date: today,
    return_type: data.outcome,
    return_reason: data.notes || (isRto ? 'RTO from delivery check' : 'Customer return from delivery check'),
    return_shipping_fee: round2(data.reverse_charge_cost),
    other_marketplace_charges: 0,
    marketplace_fee_gst: 0,
    physical_received_date: data.product_condition !== 'under_inspection' ? today : null,
    inspection_status: 'pending',
    notes: data.notes,
    created_at: now,
    updated_at: now,
  });

  const returnItemsPayload = orderItems.map((oi) => ({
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
  }));

  await db.collection('return_items').insertMany(returnItemsPayload);

  // If Customer Return on an order that wasn't delivered yet, mark delivered first if needed?
  // No — customer_returned status counts in DELIVERED_REVENUE_STATUSES in engine.ts so revenue + reversal cancel cleanly!
  await transitionOrderStatusTx(user.id, order.id, isRto ? 'rto' : 'customer_returned');

  await db.collection('orders').updateOne(
    { id: order.id, owner_id: user.id },
    {
      $set: {
        last_delivery_check_at: now,
        next_reminder_date: null,
        updated_at: now,
      },
    }
  );

  if (data.product_condition !== 'under_inspection') {
    for (const ri of returnItemsPayload) {
      await processReturnInspectionTx(user.id, ri.id, data.product_condition, data.notes || '');
    }
  }

  revalidatePath('/delivery-check');
  revalidatePath('/returns');
  revalidatePath('/orders');
  revalidatePath('/inventory');
  revalidatePath('/dashboard');
  revalidatePath('/profit-loss');
  return { success: true, returnId };
}

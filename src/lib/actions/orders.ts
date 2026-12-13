'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { transitionOrderStatusTx } from '@/lib/mongodb/transactions';
import { round2, splitGstFromInclusive } from '@/lib/accounting/gst';
import { generateDocNumber } from '@/lib/utils';
import type { BusinessProfile, Marketplace, Order, Product } from '@/types/database';

const orderItemInputSchema = z.object({
  product_id: z.string().min(1),
  quantity: z.coerce.number().int().positive(),
  selling_price: z.coerce.number().min(0),
  discount: z.coerce.number().min(0).default(0),
  commission: z.coerce.number().min(0).default(0),
  forward_shipping_fee: z.coerce.number().min(0).default(0),
  closing_fee: z.coerce.number().min(0).default(0),
  collection_fee: z.coerce.number().min(0).default(0),
  other_marketplace_fees: z.coerce.number().min(0).default(0),
  gst_on_marketplace_fees: z.coerce.number().min(0).default(0),
  marketplace_fee_itc_eligible: z.boolean().default(false),
  other_direct_costs: z.coerce.number().min(0).default(0),
});

const createOrderSchema = z.object({
  marketplace_id: z.string().min(1),
  marketplace_order_id: z.string().min(2, 'Marketplace Order ID is required').trim(),
  order_date: z.string().min(1, 'Order date is required'),
  initial_status: z.enum(['new', 'confirmed', 'packed', 'shipped', 'delivered']).default('new'),
  customer_name: z.string().optional().default(''),
  customer_reference: z.string().optional().default(''),
  shipping_state: z.string().optional().default(''),
  shipping_state_code: z.string().optional().default(''),
  shipping_pincode: z.string().optional().default(''),
  warehouse_id: z.string().min(1),
  order_notes: z.string().optional().default(''),
  items: z.array(orderItemInputSchema).min(1, 'At least one SKU item is required'),
});

export async function createOrderAction(input: z.infer<typeof createOrderSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = createOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid order data' };
  }

  const data = parsed.data;
  const [marketplace, profile, products] = await Promise.all([
    db
      .collection<Marketplace>('marketplaces')
      .findOne({ id: data.marketplace_id, owner_id: user.id }),
    db.collection<BusinessProfile>('profiles').findOne({ id: user.id }),
    db
      .collection<Product>('products')
      .find({ owner_id: user.id, id: { $in: data.items.map((i) => i.product_id) } })
      .toArray(),
  ]);

  if (!marketplace) return { error: 'Marketplace not found' };
  const productMap = new Map(products.map((p) => [p.id, p]));

  const sellerStateCode = profile?.state_code || '27';
  const isInterstate = Boolean(
    data.shipping_state_code && data.shipping_state_code !== sellerStateCode
  );

  const orderId = crypto.randomUUID();
  const now = new Date().toISOString();

  try {
    await db.collection('orders').insertOne({
      id: orderId,
      owner_id: user.id,
      internal_order_number: generateDocNumber('ORD'),
      marketplace_id: marketplace.id,
      marketplace_name: marketplace.name,
      marketplace_order_id: data.marketplace_order_id,
      order_date: data.order_date,
      order_status: 'new',
      customer_name: data.customer_name,
      customer_reference: data.customer_reference,
      shipping_state: data.shipping_state,
      shipping_state_code: data.shipping_state_code,
      shipping_pincode: data.shipping_pincode,
      is_interstate: isInterstate,
      warehouse_id: data.warehouse_id,
      settlement_status: 'unsettled',
      delivered_at: null,
      cancelled_at: null,
      order_notes: data.order_notes,
      is_deleted: false,
      created_at: now,
      updated_at: now,
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: number }).code === 11000
    ) {
      return {
        error: `Duplicate Marketplace Order ID "${data.marketplace_order_id}" for ${marketplace.name}.`,
      };
    }
    return { error: err instanceof Error ? err.message : 'Failed to create order' };
  }

  const orderItemsPayload = data.items.map((item) => {
    const prod = productMap.get(item.product_id);
    if (!prod) throw new Error('Referenced SKU not found');

    const grossLine = Math.max(0, round2(item.selling_price * item.quantity - item.discount));
    const gst = splitGstFromInclusive(grossLine, Number(prod.gst_rate || 0), isInterstate);
    const totalFees =
      item.commission +
      item.forward_shipping_fee +
      item.closing_fee +
      item.collection_fee +
      item.other_marketplace_fees +
      item.gst_on_marketplace_fees;

    return {
      id: crypto.randomUUID(),
      owner_id: user.id,
      order_id: orderId,
      product_id: prod.id,
      sku: prod.sku,
      product_name: prod.product_name,
      quantity: item.quantity,
      selling_price: round2(item.selling_price),
      discount: round2(item.discount),
      taxable_value: gst.taxableValue,
      gst_rate: gst.gstRate,
      cgst_amount: gst.cgst,
      sgst_amount: gst.sgst,
      igst_amount: gst.igst,
      gst_amount: gst.totalGst,
      product_cost_snapshot: round2(Number(prod.purchase_cost || 0)),
      commission: round2(item.commission),
      forward_shipping_fee: round2(item.forward_shipping_fee),
      closing_fee: round2(item.closing_fee),
      collection_fee: round2(item.collection_fee),
      other_marketplace_fees: round2(item.other_marketplace_fees),
      gst_on_marketplace_fees: round2(item.gst_on_marketplace_fees),
      marketplace_fee_itc_eligible: item.marketplace_fee_itc_eligible,
      other_direct_costs: round2(item.other_direct_costs),
      settlement_amount: round2(grossLine - totalFees),
      created_at: now,
    };
  });

  await db.collection('order_items').insertMany(orderItemsPayload);

  if (data.initial_status !== 'new') {
    try {
      await transitionOrderStatusTx(user.id, orderId, data.initial_status);
    } catch (err) {
      return {
        error: `Order created as New, but status transition to ${data.initial_status} failed: ${
          err instanceof Error ? err.message : 'Error'
        }`,
        id: orderId,
      };
    }
  }

  revalidatePath('/orders');
  revalidatePath('/inventory');
  revalidatePath('/dashboard');
  return { success: true, id: orderId };
}

export async function transitionOrderStatusAction(orderId: string, newStatus: string) {
  const { user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  try {
    await transitionOrderStatusTx(user.id, orderId, newStatus);
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Status transition failed' };
  }

  revalidatePath('/orders');
  revalidatePath(`/orders/${orderId}`);
  revalidatePath('/inventory');
  revalidatePath('/dashboard');
  revalidatePath('/profit-loss');
  return { success: true };
}

export async function deleteDraftOrderAction(orderId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const order = await db
    .collection<Order>('orders')
    .findOne({ id: orderId, owner_id: user.id });

  if (!order) return { error: 'Order not found' };
  if (!['new', 'confirmed'].includes(order.order_status)) {
    return {
      error:
        'Only draft orders (New / Confirmed) can be deleted. Cancel or log a return for shipped/delivered orders.',
    };
  }

  await db.collection('order_items').deleteMany({ order_id: orderId, owner_id: user.id });
  await db.collection('orders').deleteOne({ id: orderId, owner_id: user.id });

  revalidatePath('/orders');
  return { success: true };
}

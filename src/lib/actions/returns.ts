'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import {
  processReturnInspectionTx,
  transitionOrderStatusTx,
} from '@/lib/mongodb/transactions';
import { round2 } from '@/lib/accounting/gst';
import { generateDocNumber } from '@/lib/utils';
import type { Order, OrderItem, ReturnItem } from '@/types/database';

const createReturnSchema = z.object({
  order_id: z.string().min(1),
  return_date: z.string().min(1),
  return_type: z.enum([
    'customer_return',
    'rto',
    'wrong_product_return',
    'empty_box_return',
    'damaged_product_return',
    'missing_product',
    'replacement',
  ]),
  return_reason: z.string().optional().default(''),
  return_shipping_fee: z.coerce.number().min(0).default(0),
  other_marketplace_charges: z.coerce.number().min(0).default(0),
  marketplace_fee_gst: z.coerce.number().min(0).default(0),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        order_item_id: z.string().min(1),
        return_quantity: z.coerce.number().int().positive(),
        refund_amount: z.coerce.number().min(0).default(0),
      })
    )
    .min(1, 'Select at least one order item'),
  process_inspection_now: z.boolean().default(false),
  initial_condition: z
    .enum([
      'under_inspection',
      'good_resellable',
      'damaged',
      'wrong_product',
      'empty_box',
      'missing',
    ])
    .default('under_inspection'),
  wrong_item_description: z.string().optional().default(''),
  create_claim: z.boolean().default(false),
  claim_amount: z.coerce.number().min(0).default(0),
  claim_reference: z.string().optional().default(''),
});

export async function createReturnAction(input: z.infer<typeof createReturnSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = createReturnSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid return data' };
  }

  const data = parsed.data;
  const [order, orderItems] = await Promise.all([
    db.collection<Order>('orders').findOne({ id: data.order_id, owner_id: user.id }),
    db.collection<OrderItem>('order_items').find({ order_id: data.order_id, owner_id: user.id }).toArray(),
  ]);

  if (!order) return { error: 'Original order not found' };
  const oiMap = new Map(orderItems.map((oi) => [oi.id, oi]));

  const existingReturnItems = await db
    .collection<ReturnItem>('return_items')
    .find({
      owner_id: user.id,
      order_item_id: { $in: data.items.map((i) => i.order_item_id) },
    })
    .toArray();

  const alreadyReturnedMap = new Map<string, number>();
  for (const eri of existingReturnItems) {
    alreadyReturnedMap.set(
      eri.order_item_id,
      (alreadyReturnedMap.get(eri.order_item_id) || 0) + Number(eri.return_quantity || 0)
    );
  }

  for (const reqItem of data.items) {
    const oi = oiMap.get(reqItem.order_item_id);
    if (!oi) return { error: 'Referenced order item not found' };
    const prevReturned = alreadyReturnedMap.get(reqItem.order_item_id) || 0;
    if (prevReturned + reqItem.return_quantity > Number(oi.quantity)) {
      return {
        error: `Cannot return ${reqItem.return_quantity} units of ${oi.sku}; ordered ${oi.quantity}, already returned ${prevReturned}.`,
      };
    }
  }

  const returnId = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.collection('returns').insertOne({
    id: returnId,
    owner_id: user.id,
    return_number: generateDocNumber(data.return_type === 'rto' ? 'RTO' : 'RET'),
    order_id: order.id,
    marketplace_id: order.marketplace_id,
    return_date: data.return_date,
    return_type: data.return_type,
    return_reason: data.return_reason,
    return_shipping_fee: round2(data.return_shipping_fee),
    other_marketplace_charges: round2(data.other_marketplace_charges),
    marketplace_fee_gst: round2(data.marketplace_fee_gst),
    physical_received_date: null,
    inspection_status: 'pending',
    notes: data.notes,
    created_at: now,
    updated_at: now,
  });

  const returnItemsPayload = data.items.map((item) => {
    const oi = oiMap.get(item.order_item_id)!;
    const isRto = data.return_type === 'rto';
    const unitTaxable = Number(oi.quantity) > 0 ? Number(oi.taxable_value) / Number(oi.quantity) : 0;
    const unitGst = Number(oi.quantity) > 0 ? Number(oi.gst_amount) / Number(oi.quantity) : 0;

    return {
      id: crypto.randomUUID(),
      owner_id: user.id,
      return_id: returnId,
      order_item_id: oi.id,
      product_id: oi.product_id,
      sku: oi.sku,
      return_quantity: item.return_quantity,
      refund_amount: isRto ? 0 : round2(item.refund_amount),
      taxable_reversal: isRto ? 0 : round2(unitTaxable * item.return_quantity),
      gst_reversal: isRto ? 0 : round2(unitGst * item.return_quantity),
      product_cost_snapshot: round2(Number(oi.product_cost_snapshot || 0)),
      product_condition: 'under_inspection',
      wrong_item_description: data.wrong_item_description || '',
      inventory_processed: false,
      inspected_at: null,
      created_at: now,
    };
  });

  await db.collection('return_items').insertMany(returnItemsPayload);

  const targetOrderStatus = data.return_type === 'rto' ? 'rto' : 'customer_returned';
  await transitionOrderStatusTx(user.id, order.id, targetOrderStatus);

  if (data.process_inspection_now && data.initial_condition !== 'under_inspection') {
    for (const ri of returnItemsPayload) {
      await processReturnInspectionTx(
        user.id,
        ri.id,
        data.initial_condition,
        data.wrong_item_description || ''
      );
    }
  }

  if (data.create_claim && returnItemsPayload[0]) {
    await db.collection('return_claims').updateOne(
      { owner_id: user.id, return_item_id: returnItemsPayload[0].id },
      {
        $set: {
          return_id: returnId,
          marketplace_id: order.marketplace_id,
          claim_reference: data.claim_reference || generateDocNumber('CLM'),
          filed_date: data.return_date,
          claim_amount: round2(data.claim_amount),
          approved_amount: 0,
          actual_recovery_amount: 0,
          recovery_date: null,
          claim_status: 'pending',
          evidence_notes: data.return_reason || data.wrong_item_description || '',
          updated_at: now,
        },
        $setOnInsert: {
          id: crypto.randomUUID(),
          owner_id: user.id,
          return_item_id: returnItemsPayload[0].id,
          created_at: now,
        },
      },
      { upsert: true }
    );
  }

  revalidatePath('/returns');
  revalidatePath('/claims');
  revalidatePath('/orders');
  revalidatePath('/inventory');
  revalidatePath('/dashboard');
  revalidatePath('/profit-loss');
  return { success: true, id: returnId };
}

export async function inspectReturnItemAction(input: {
  return_item_id: string;
  return_id: string;
  condition: 'good_resellable' | 'damaged' | 'wrong_product' | 'empty_box' | 'missing';
  wrong_item_description?: string;
}) {
  const { user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  try {
    await processReturnInspectionTx(
      user.id,
      input.return_item_id,
      input.condition,
      input.wrong_item_description || ''
    );
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Inspection failed' };
  }

  revalidatePath(`/returns/${input.return_id}`);
  revalidatePath('/returns');
  revalidatePath('/inventory');
  revalidatePath('/dashboard');
  revalidatePath('/profit-loss');
  return { success: true };
}

const upsertClaimSchema = z.object({
  id: z.string().optional(),
  return_id: z.string().min(1),
  return_item_id: z.string().min(1),
  marketplace_id: z.string().min(1),
  claim_reference: z.string().min(1, 'Claim reference is required'),
  filed_date: z.string().nullable().optional(),
  claim_amount: z.coerce.number().min(0),
  approved_amount: z.coerce.number().min(0).default(0),
  actual_recovery_amount: z.coerce.number().min(0).default(0),
  recovery_date: z.string().nullable().optional(),
  claim_status: z.enum([
    'not_filed',
    'pending',
    'approved',
    'rejected',
    'partially_approved',
    'recovered',
  ]),
  evidence_notes: z.string().optional().default(''),
});

export async function upsertReturnClaimAction(input: z.infer<typeof upsertClaimSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = upsertClaimSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid claim data' };
  }

  const data = parsed.data;
  if (data.claim_status !== 'recovered' && data.actual_recovery_amount > 0) {
    return {
      error: 'Actual recovery amount can only be recorded when Claim Status is "Recovered".',
    };
  }

  const now = new Date().toISOString();
  await db.collection('return_claims').updateOne(
    { owner_id: user.id, return_item_id: data.return_item_id },
    {
      $set: {
        return_id: data.return_id,
        marketplace_id: data.marketplace_id,
        claim_reference: data.claim_reference,
        filed_date: data.filed_date || null,
        claim_amount: round2(data.claim_amount),
        approved_amount: round2(data.approved_amount),
        actual_recovery_amount:
          data.claim_status === 'recovered' ? round2(data.actual_recovery_amount) : 0,
        recovery_date: data.claim_status === 'recovered' ? data.recovery_date || null : null,
        claim_status: data.claim_status,
        evidence_notes: data.evidence_notes,
        updated_at: now,
      },
      $setOnInsert: {
        id: data.id || crypto.randomUUID(),
        owner_id: user.id,
        return_item_id: data.return_item_id,
        created_at: now,
      },
    },
    { upsert: true }
  );

  revalidatePath('/claims');
  revalidatePath(`/returns/${data.return_id}`);
  revalidatePath('/profit-loss');
  revalidatePath('/dashboard');
  return { success: true };
}

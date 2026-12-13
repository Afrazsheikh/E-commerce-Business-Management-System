'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { computeGstFromTaxable, round2 } from '@/lib/accounting/gst';
import { generateDocNumber } from '@/lib/utils';
import type { Expense, OrderItem } from '@/types/database';

const expenseSchema = z.object({
  id: z.string().optional(),
  expense_date: z.string().min(1),
  category: z.enum([
    'product_purchase',
    'packaging',
    'advertising',
    'warehouse',
    'labour',
    'shipping',
    'marketplace_charges',
    'return_charges',
    'software',
    'internet',
    'other_expenses',
  ]),
  description: z.string().min(2, 'Description is required'),
  marketplace_id: z.string().nullable().optional(),
  amount_before_gst: z.coerce.number().min(0),
  gst_rate: z.coerce.number().min(0).max(100),
  is_interstate: z.boolean().default(false),
  itc_eligible: z.boolean().default(false),
  invoice_number: z.string().optional().default(''),
  payment_status: z.enum(['draft', 'pending', 'paid', 'cancelled']).default('paid'),
  notes: z.string().optional().default(''),
});

export async function saveExpenseAction(input: z.infer<typeof expenseSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid expense data' };
  }

  const d = parsed.data;
  const gst = computeGstFromTaxable(d.amount_before_gst, d.gst_rate, d.is_interstate);
  const now = new Date().toISOString();

  const payload = {
    owner_id: user.id,
    expense_date: d.expense_date,
    category: d.category,
    description: d.description,
    marketplace_id: d.marketplace_id || null,
    amount_before_gst: gst.taxableValue,
    gst_rate: gst.gstRate,
    gst_amount: gst.totalGst,
    cgst_amount: gst.cgst,
    sgst_amount: gst.sgst,
    igst_amount: gst.igst,
    total_amount: gst.grossAmount,
    itc_eligible: d.itc_eligible,
    invoice_number: d.invoice_number,
    payment_status: d.payment_status,
    notes: d.notes,
    updated_at: now,
  };

  if (d.id) {
    await db
      .collection('expenses')
      .updateOne({ id: d.id, owner_id: user.id }, { $set: payload });
  } else {
    await db.collection('expenses').insertOne({
      id: crypto.randomUUID(),
      ...payload,
      expense_number: generateDocNumber('EXP'),
      created_at: now,
    });
  }

  revalidatePath('/expenses');
  revalidatePath('/profit-loss');
  revalidatePath('/dashboard');
  return { success: true };
}

export async function deleteDraftExpenseAction(expenseId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const exp = await db
    .collection<Expense>('expenses')
    .findOne({ id: expenseId, owner_id: user.id });

  if (!exp) return { error: 'Expense not found' };
  if (exp.payment_status !== 'draft') {
    return { error: 'Only Draft expenses can be deleted. Mark posted expenses as Cancelled instead.' };
  }

  await db.collection('expenses').deleteOne({ id: expenseId, owner_id: user.id });
  revalidatePath('/expenses');
  return { success: true };
}

const settlementSchema = z.object({
  marketplace_id: z.string().min(1),
  settlement_reference: z.string().min(2, 'Settlement reference is required').trim(),
  settlement_date: z.string().min(1),
  gross_sales: z.coerce.number().min(0),
  refunds: z.coerce.number().min(0),
  commission: z.coerce.number().min(0),
  shipping_charges: z.coerce.number().min(0),
  other_fees: z.coerce.number().min(0),
  gst_on_fees: z.coerce.number().min(0),
  tds_amount: z.coerce.number().min(0),
  tcs_amount: z.coerce.number().min(0),
  other_deductions: z.coerce.number().min(0),
  actual_bank_received: z.coerce.number(),
  notes: z.string().optional().default(''),
  linked_order_ids: z.array(z.string()).optional().default([]),
});

export async function createSettlementAction(input: z.infer<typeof settlementSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = settlementSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid settlement data' };
  }

  const d = parsed.data;
  const expectedNetPayout = round2(
    d.gross_sales -
      d.refunds -
      d.commission -
      d.shipping_charges -
      d.other_fees -
      d.gst_on_fees -
      d.tds_amount -
      d.tcs_amount -
      d.other_deductions
  );
  const difference = round2(d.actual_bank_received - expectedNetPayout);

  const settlementId = crypto.randomUUID();
  const now = new Date().toISOString();

  try {
    await db.collection('settlements').insertOne({
      id: settlementId,
      owner_id: user.id,
      settlement_number: generateDocNumber('SET'),
      marketplace_id: d.marketplace_id,
      settlement_reference: d.settlement_reference,
      settlement_date: d.settlement_date,
      gross_sales: round2(d.gross_sales),
      refunds: round2(d.refunds),
      commission: round2(d.commission),
      shipping_charges: round2(d.shipping_charges),
      other_fees: round2(d.other_fees),
      gst_on_fees: round2(d.gst_on_fees),
      tds_amount: round2(d.tds_amount),
      tcs_amount: round2(d.tcs_amount),
      other_deductions: round2(d.other_deductions),
      net_payout: expectedNetPayout,
      actual_bank_received: round2(d.actual_bank_received),
      difference,
      notes: d.notes,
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
        error: `Settlement reference "${d.settlement_reference}" already exists for this marketplace.`,
      };
    }
    return { error: err instanceof Error ? err.message : 'Failed to create settlement' };
  }

  if (d.linked_order_ids.length > 0) {
    const linkedOrders = await db
      .collection<OrderItem>('order_items')
      .find({ owner_id: user.id, order_id: { $in: d.linked_order_ids } })
      .toArray();

    const byOrder = new Map<string, number>();
    for (const oi of linkedOrders) {
      byOrder.set(oi.order_id, (byOrder.get(oi.order_id) || 0) + Number(oi.settlement_amount || 0));
    }

    const linePayload = d.linked_order_ids.map((oid) => ({
      id: crypto.randomUUID(),
      owner_id: user.id,
      settlement_id: settlementId,
      order_id: oid,
      return_id: null,
      transaction_type: 'order_payout',
      gross_amount: round2(byOrder.get(oid) || 0),
      fee_amount: 0,
      tax_amount: 0,
      net_amount: round2(byOrder.get(oid) || 0),
      notes: '',
      created_at: now,
    }));

    await db.collection('settlement_items').insertMany(linePayload);
    await db
      .collection('orders')
      .updateMany(
        { owner_id: user.id, id: { $in: d.linked_order_ids } },
        { $set: { settlement_status: 'settled', updated_at: now } }
      );
  }

  revalidatePath('/settlements');
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  return { success: true, id: settlementId };
}

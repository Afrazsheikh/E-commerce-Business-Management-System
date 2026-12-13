'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { receivePurchaseTx } from '@/lib/mongodb/transactions';
import { computeGstFromTaxable, round2 } from '@/lib/accounting/gst';
import { generateDocNumber } from '@/lib/utils';

const purchaseSchema = z.object({
  id: z.string().optional(),
  supplier_name: z.string().min(2, 'Supplier name is required'),
  invoice_number: z.string().optional().default(''),
  purchase_date: z.string().min(1, 'Purchase date is required'),
  warehouse_id: z.string().min(1),
  supplier_state_code: z.string().optional().default(''),
  is_interstate: z.boolean().default(false),
  payment_status: z.enum(['pending', 'partial', 'paid']).default('paid'),
  mark_received_immediately: z.boolean().default(true),
  itc_eligible: z.boolean().default(true),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        product_id: z.string().min(1),
        sku: z.string().min(1),
        quantity: z.coerce.number().int().positive('Quantity must be > 0'),
        unit_cost: z.coerce.number().min(0, 'Unit cost must be >= 0'),
        gst_rate: z.coerce.number().min(0).max(100),
      })
    )
    .min(1, 'At least one SKU item is required'),
});

export async function createPurchaseAction(input: z.infer<typeof purchaseSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid purchase payload' };
  }

  const data = parsed.data;
  const now = new Date().toISOString();
  const purchaseId = crypto.randomUUID();

  let subtotalTaxable = 0;
  let cgstSum = 0;
  let sgstSum = 0;
  let igstSum = 0;
  let totalAmount = 0;

  const preparedItems = data.items.map((item) => {
    const lineTaxable = round2(item.quantity * item.unit_cost);
    const gst = computeGstFromTaxable(lineTaxable, item.gst_rate, data.is_interstate);
    subtotalTaxable += gst.taxableValue;
    cgstSum += gst.cgst;
    sgstSum += gst.sgst;
    igstSum += gst.igst;
    totalAmount += gst.grossAmount;
    return {
      id: crypto.randomUUID(),
      owner_id: user.id,
      purchase_id: purchaseId,
      product_id: item.product_id,
      sku: item.sku,
      quantity: item.quantity,
      unit_cost: round2(item.unit_cost),
      taxable_amount: gst.taxableValue,
      gst_rate: item.gst_rate,
      cgst_amount: gst.cgst,
      sgst_amount: gst.sgst,
      igst_amount: gst.igst,
      total_amount: gst.grossAmount,
      created_at: now,
    };
  });

  await db.collection('stock_purchases').insertOne({
    id: purchaseId,
    owner_id: user.id,
    purchase_number: generateDocNumber('PUR'),
    supplier_name: data.supplier_name,
    invoice_number: data.invoice_number,
    purchase_date: data.purchase_date,
    warehouse_id: data.warehouse_id,
    supplier_state_code: data.supplier_state_code,
    is_interstate: data.is_interstate,
    subtotal_taxable: round2(subtotalTaxable),
    cgst_amount: round2(cgstSum),
    sgst_amount: round2(sgstSum),
    igst_amount: round2(igstSum),
    total_amount: round2(totalAmount),
    payment_status: data.payment_status,
    receipt_status: 'ordered',
    received_at: null,
    itc_eligible: data.itc_eligible,
    notes: data.notes,
    created_at: now,
    updated_at: now,
  });

  await db.collection('stock_purchase_items').insertMany(preparedItems);

  if (data.mark_received_immediately) {
    try {
      await receivePurchaseTx(user.id, purchaseId);
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Failed to receive purchase' };
    }
  }

  revalidatePath('/purchases');
  revalidatePath('/inventory');
  revalidatePath('/products');
  revalidatePath('/dashboard');
  return { success: true, id: purchaseId };
}

export async function receivePurchaseAction(purchaseId: string) {
  const { user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  try {
    await receivePurchaseTx(user.id, purchaseId);
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to receive purchase' };
  }

  revalidatePath('/purchases');
  revalidatePath('/inventory');
  revalidatePath('/products');
  revalidatePath('/dashboard');
  return { success: true };
}

export async function updatePurchasePaymentAction(
  purchaseId: string,
  payment_status: 'pending' | 'partial' | 'paid'
) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  await db
    .collection('stock_purchases')
    .updateOne(
      { id: purchaseId, owner_id: user.id },
      { $set: { payment_status, updated_at: new Date().toISOString() } }
    );

  revalidatePath('/purchases');
  return { success: true };
}

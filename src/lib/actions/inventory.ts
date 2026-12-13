'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { round2 } from '@/lib/accounting/gst';
import type { BusinessProfile, InventoryMovement, Product } from '@/types/database';

const adjustmentSchema = z.object({
  product_id: z.string().min(1),
  warehouse_id: z.string().min(1),
  movement_type: z.enum([
    'stock_adjustment',
    'damaged_stock',
    'missing_stock',
    'stock_write_off',
  ]),
  bucket: z.enum(['sellable', 'damaged', 'missing']),
  quantity_delta: z.coerce.number().int().refine((n) => n !== 0, 'Quantity change cannot be 0'),
  reason: z.string().min(3, 'A clear reason is required for every inventory adjustment'),
  notes: z.string().optional().default(''),
});

export async function createInventoryAdjustmentAction(input: z.infer<typeof adjustmentSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = adjustmentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid adjustment data' };
  }

  const data = parsed.data;
  const [product, profile] = await Promise.all([
    db.collection<Product>('products').findOne({ id: data.product_id, owner_id: user.id }),
    db.collection<BusinessProfile>('profiles').findOne({ id: user.id }),
  ]);

  if (!product) return { error: 'Product not found' };

  if (data.quantity_delta < 0 && !profile?.allow_negative_stock) {
    const movements = await db
      .collection<InventoryMovement>('inventory_movements')
      .find({ owner_id: user.id, product_id: data.product_id, bucket: data.bucket })
      .toArray();

    const currentQty = movements.reduce((sum, m) => sum + Number(m.quantity_delta || 0), 0);
    if (currentQty + data.quantity_delta < 0) {
      return {
        error: `Cannot reduce ${data.bucket} stock below 0 (current: ${currentQty}). Enable "Allow Negative Stock" in Settings if intentional.`,
      };
    }
  }

  const unitCost = round2(Number(product.purchase_cost || 0));
  const totalCost = round2(Math.abs(data.quantity_delta) * unitCost);
  const now = new Date().toISOString();

  await db.collection('inventory_movements').insertOne({
    id: crypto.randomUUID(),
    owner_id: user.id,
    product_id: product.id,
    sku: product.sku,
    warehouse_id: data.warehouse_id,
    movement_type: data.movement_type,
    bucket: data.bucket,
    quantity_delta: data.quantity_delta,
    unit_cost: unitCost,
    total_cost: totalCost,
    movement_date: now,
    reference_type: 'manual',
    reference_id: null,
    reference_code: 'ADJ',
    idempotency_key: null,
    reason: data.reason,
    notes: data.notes,
    created_at: now,
  });

  revalidatePath('/inventory');
  revalidatePath('/inventory/history');
  revalidatePath('/products');
  revalidatePath('/dashboard');
  return { success: true };
}

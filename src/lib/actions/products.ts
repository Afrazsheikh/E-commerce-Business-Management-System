'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { round2 } from '@/lib/accounting/gst';

const productSchema = z.object({
  id: z.string().optional(),
  product_name: z.string().min(2, 'Product name is required'),
  product_group: z.string().optional().default(''),
  variant_label: z.string().optional().default(''),
  sku: z.string().min(2, 'SKU is required').transform((s) => s.trim().toUpperCase()),
  category: z.string().min(1, 'Category is required'),
  description: z.string().optional().default(''),
  hsn_code: z.string().optional().default(''),
  gst_rate: z.coerce.number().min(0).max(100),
  purchase_cost: z.coerce.number().min(0),
  default_packaging_cost: z.coerce.number().min(0).optional().default(0),
  selling_price: z.coerce.number().min(0),
  opening_stock: z.coerce.number().int().min(0),
  minimum_stock_alert: z.coerce.number().int().min(0),
  status: z.enum(['active', 'inactive', 'archived']).default('active'),
});

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code: number }).code === 11000;
}

export async function createProductAction(input: z.infer<typeof productSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid product data' };
  }

  const fields = {
    product_name: parsed.data.product_name,
    product_group: parsed.data.product_group,
    variant_label: parsed.data.variant_label,
    sku: parsed.data.sku,
    category: parsed.data.category,
    description: parsed.data.description,
    hsn_code: parsed.data.hsn_code,
    gst_rate: parsed.data.gst_rate,
    purchase_cost: round2(parsed.data.purchase_cost),
    default_packaging_cost: round2(parsed.data.default_packaging_cost),
    selling_price: round2(parsed.data.selling_price),
    opening_stock: parsed.data.opening_stock,
    minimum_stock_alert: parsed.data.minimum_stock_alert,
    status: parsed.data.status,
  };

  let warehouse = await db
    .collection('warehouses')
    .findOne({ owner_id: user.id, is_default: true });

  const now = new Date().toISOString();
  if (!warehouse) {
    const whId = crypto.randomUUID();
    const whDoc = {
      id: whId,
      owner_id: user.id,
      name: 'Main Warehouse',
      code: 'WH-01',
      address: '',
      state: 'Maharashtra',
      state_code: '27',
      pincode: '',
      is_default: true,
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    await db.collection('warehouses').insertOne(whDoc);
    warehouse = whDoc as unknown as typeof warehouse;
  }

  const productId = crypto.randomUUID();
  try {
    await db.collection('products').insertOne({
      id: productId,
      owner_id: user.id,
      ...fields,
      created_at: now,
      updated_at: now,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) return { error: `SKU "${fields.sku}" already exists.` };
    return { error: err instanceof Error ? err.message : 'Failed to create product' };
  }

  if (fields.opening_stock > 0 && warehouse) {
    const totalCost = round2(fields.opening_stock * fields.purchase_cost);
    await db.collection('inventory_movements').updateOne(
      { owner_id: user.id, idempotency_key: `opening:${productId}` },
      {
        $setOnInsert: {
          id: crypto.randomUUID(),
          owner_id: user.id,
          product_id: productId,
          sku: fields.sku,
          warehouse_id: warehouse.id,
          movement_type: 'opening_stock',
          bucket: 'sellable',
          quantity_delta: fields.opening_stock,
          unit_cost: fields.purchase_cost,
          total_cost: totalCost,
          movement_date: now,
          reference_type: 'opening',
          reference_id: productId,
          reference_code: fields.sku,
          idempotency_key: `opening:${productId}`,
          reason: 'Initial opening stock on SKU creation',
          notes: '',
          created_at: now,
        },
      },
      { upsert: true }
    );
  }

  revalidatePath('/products');
  revalidatePath('/inventory');
  revalidatePath('/dashboard');
  return { success: true, id: productId };
}

export async function updateProductAction(input: z.infer<typeof productSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = productSchema.safeParse(input);
  if (!parsed.success || !parsed.data.id) {
    return { error: parsed.error?.issues[0]?.message || 'Product ID is required' };
  }

  const id = parsed.data.id;
  const fields = {
    product_name: parsed.data.product_name,
    product_group: parsed.data.product_group,
    variant_label: parsed.data.variant_label,
    sku: parsed.data.sku,
    category: parsed.data.category,
    description: parsed.data.description,
    hsn_code: parsed.data.hsn_code,
    gst_rate: parsed.data.gst_rate,
    purchase_cost: round2(parsed.data.purchase_cost),
    default_packaging_cost: round2(parsed.data.default_packaging_cost),
    selling_price: round2(parsed.data.selling_price),
    minimum_stock_alert: parsed.data.minimum_stock_alert,
    status: parsed.data.status,
    updated_at: new Date().toISOString(),
  };

  try {
    await db
      .collection('products')
      .updateOne({ id, owner_id: user.id }, { $set: fields });
  } catch (err) {
    if (isDuplicateKeyError(err)) return { error: `SKU "${fields.sku}" already exists.` };
    return { error: err instanceof Error ? err.message : 'Failed to update product' };
  }

  revalidatePath('/products');
  revalidatePath(`/products/${id}`);
  revalidatePath('/inventory');
  return { success: true };
}

export async function archiveProductAction(productId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  await db
    .collection('products')
    .updateOne(
      { id: productId, owner_id: user.id },
      { $set: { status: 'archived', updated_at: new Date().toISOString() } }
    );

  revalidatePath('/products');
  revalidatePath(`/products/${productId}`);
  return { success: true };
}

export async function upsertMarketplaceListingAction(input: {
  product_id: string;
  marketplace_id: string;
  marketplace_sku: string;
  selling_price: number;
}) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const now = new Date().toISOString();
  await db.collection('marketplace_listings').updateOne(
    {
      owner_id: user.id,
      product_id: input.product_id,
      marketplace_id: input.marketplace_id,
    },
    {
      $set: {
        marketplace_sku: input.marketplace_sku,
        selling_price: round2(input.selling_price),
        is_active: true,
        updated_at: now,
      },
      $setOnInsert: {
        id: crypto.randomUUID(),
        owner_id: user.id,
        product_id: input.product_id,
        marketplace_id: input.marketplace_id,
        created_at: now,
      },
    },
    { upsert: true }
  );

  revalidatePath(`/products/${input.product_id}`);
  return { success: true };
}

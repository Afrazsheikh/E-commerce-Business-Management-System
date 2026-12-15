'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';

const businessProfileSchema = z.object({
  business_name: z.string().min(2, 'Business name is required'),
  owner_name: z.string().min(1, 'Owner name is required'),
  business_email: z.string().email('Valid email required'),
  phone_number: z.string().optional().default(''),
  business_address: z.string().optional().default(''),
  state: z.string().min(1, 'State is required'),
  state_code: z.string().min(2, 'State code is required'),
  gstin: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(val),
      'Invalid 15-character Indian GSTIN format'
    )
    .optional()
    .default(''),
  financial_year_start_month: z.coerce.number().int().min(1).max(12),
  allow_negative_stock: z.boolean().default(false),
  enable_stock_reservation: z.boolean().default(true),
  delhivery_api_token: z.string().trim().optional().default(''),
  ship24_api_key: z.string().trim().optional().default(''),
  ship24_webhook_secret: z.string().trim().optional().default(''),
});

export async function updateBusinessProfileAction(input: z.infer<typeof businessProfileSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = businessProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid business profile data' };
  }

  const now = new Date().toISOString();
  await db.collection('profiles').updateOne(
    { id: user.id },
    {
      $set: {
        ...parsed.data,
        gstin: parsed.data.gstin.toUpperCase(),
        delhivery_api_token: parsed.data.delhivery_api_token || '',
        ship24_api_key: parsed.data.ship24_api_key || '',
        ship24_webhook_secret: parsed.data.ship24_webhook_secret || '',
        default_currency: 'INR',
        updated_at: now,
      },
      $setOnInsert: {
        id: user.id,
        created_at: now,
      },
    },
    { upsert: true }
  );

  revalidatePath('/settings/business');
  revalidatePath('/dashboard');
  return { success: true };
}

const marketplaceSchema = z.object({
  id: z.string().min(1),
  default_commission_pct: z.coerce.number().min(0).max(100),
  default_commission_fixed: z.coerce.number().min(0),
  default_forward_shipping: z.coerce.number().min(0),
  default_closing_fee: z.coerce.number().min(0),
  default_collection_fee: z.coerce.number().min(0),
  default_return_shipping_fee: z.coerce.number().min(0),
  default_rto_fee: z.coerce.number().min(0),
  default_other_charges: z.coerce.number().min(0),
  gst_on_fees_rate: z.coerce.number().min(0).max(100),
  is_active: z.boolean(),
  notes: z.string().optional().default(''),
});

export async function updateMarketplaceAction(input: z.infer<typeof marketplaceSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = marketplaceSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid marketplace settings' };
  }

  const { id, ...fields } = parsed.data;
  await db.collection('marketplaces').updateOne(
    { id, owner_id: user.id },
    { $set: { ...fields, updated_at: new Date().toISOString() } }
  );

  revalidatePath('/settings/marketplaces');
  revalidatePath('/orders/new');
  return { success: true };
}

const warehouseSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2, 'Warehouse name required'),
  code: z.string().min(2, 'Warehouse code required'),
  address: z.string().optional().default(''),
  state: z.string().min(1, 'State is required'),
  state_code: z.string().min(2, 'State code is required'),
  pincode: z.string().optional().default(''),
  is_default: z.boolean().default(true),
  is_active: z.boolean().default(true),
});

export async function saveWarehouseAction(input: z.infer<typeof warehouseSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = warehouseSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid warehouse data' };
  }

  const { id, ...fields } = parsed.data;
  const now = new Date().toISOString();

  if (fields.is_default) {
    await db
      .collection('warehouses')
      .updateMany({ owner_id: user.id }, { $set: { is_default: false } });
  }

  if (id) {
    await db
      .collection('warehouses')
      .updateOne({ id, owner_id: user.id }, { $set: { ...fields, updated_at: now } });
  } else {
    await db.collection('warehouses').insertOne({
      id: crypto.randomUUID(),
      owner_id: user.id,
      ...fields,
      created_at: now,
      updated_at: now,
    });
  }

  revalidatePath('/settings/warehouse');
  return { success: true };
}

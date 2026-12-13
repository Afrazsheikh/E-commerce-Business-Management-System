'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { transitionOrderStatusTx } from '@/lib/mongodb/transactions';
import { round2, splitGstFromInclusive } from '@/lib/accounting/gst';
import { generateDocNumber } from '@/lib/utils';
import type { BusinessProfile, Marketplace, Order, Product } from '@/types/database';

export async function findExistingMarketplaceOrderIdsAction(
  marketplaceId: string,
  orderIds: string[]
): Promise<{ existingIds: string[]; error?: string }> {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { existingIds: [], error: 'Unauthorized' };
  if (!orderIds.length) return { existingIds: [] };

  const existing = await db
    .collection<Order>('orders')
    .find(
      {
        owner_id: user.id,
        marketplace_id: marketplaceId,
        marketplace_order_id: { $in: orderIds },
        is_deleted: { $ne: true },
      },
      { projection: { _id: 0, marketplace_order_id: 1 } }
    )
    .toArray();

  return {
    existingIds: existing.map((o) => o.marketplace_order_id),
  };
}

const newProductDraftSchema = z.object({
  sku: z.string().min(1).transform((s) => s.trim().toUpperCase()),
  product_name: z.string().min(1).trim(),
  hsn_code: z.string().optional().default(''),
  variant_label: z.string().optional().default(''),
  purchase_cost: z.coerce.number().min(0),
  packaging_cost: z.coerce.number().min(0).default(0),
  selling_price: z.coerce.number().min(0).default(0),
  gst_rate: z.coerce.number().min(0).max(100).default(5),
});

const bulkRowSchema = z.object({
  marketplace_order_id: z.string().min(2).trim(),
  order_date: z.string().min(1),
  product_id: z.string().optional().default(''),
  new_sku_key: z.string().optional().default(''),
  quantity: z.coerce.number().int().positive(),
  selling_price: z.coerce.number().min(0),
  discount: z.coerce.number().min(0).default(0),
  customer_name: z.string().optional().default(''),
  shipping_address: z.string().optional().default(''),
  shipping_city: z.string().optional().default(''),
  shipping_state: z.string().optional().default(''),
  shipping_state_code: z.string().optional().default(''),
  shipping_pincode: z.string().optional().default(''),
  courier: z.string().optional().default(''),
  awb: z.string().optional().default(''),
  invoice_number: z.string().optional().default(''),
  payment_mode: z.string().optional().default(''),
});

const bulkImportSchema = z.object({
  marketplace_id: z.string().min(1),
  warehouse_id: z.string().min(1),
  initial_status: z.enum(['new', 'confirmed', 'packed', 'shipped', 'delivered']).default('packed'),
  new_products: z.array(newProductDraftSchema).optional().default([]),
  rows: z.array(bulkRowSchema).min(1, 'Select at least one new order to import'),
});

export async function bulkImportLabelOrdersAction(input: z.infer<typeof bulkImportSchema>) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const parsed = bulkImportSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || 'Invalid label import payload' };
  }

  const data = parsed.data;
  const now = new Date().toISOString();

  // 1. Auto-create any NEW SKUs that were not already in products
  const autoCreatedBySku = new Map<string, Product>();
  let createdProductsCount = 0;

  if (data.new_products.length > 0) {
    const existingBySku = await db
      .collection<Product>('products')
      .find({
        owner_id: user.id,
        sku: { $in: data.new_products.map((np) => np.sku) },
      })
      .toArray();

    for (const ep of existingBySku) {
      autoCreatedBySku.set(ep.sku.toUpperCase(), ep);
    }

    for (const np of data.new_products) {
      const skuKey = np.sku.toUpperCase();
      if (autoCreatedBySku.has(skuKey)) {
        // Product already exists — skip creating!
        continue;
      }

      const newProd: Product = {
        id: crypto.randomUUID(),
        owner_id: user.id,
        product_name: np.product_name,
        product_group: np.product_name,
        variant_label: np.variant_label || '',
        sku: skuKey,
        category: 'General',
        description: 'Auto-created from shipping label PDF import',
        hsn_code: np.hsn_code || '',
        gst_rate: np.gst_rate,
        purchase_cost: round2(np.purchase_cost),
        default_packaging_cost: round2(np.packaging_cost),
        selling_price: round2(np.selling_price),
        opening_stock: 0,
        minimum_stock_alert: 5,
        status: 'active',
        created_at: now,
        updated_at: now,
      };

      try {
        await db.collection('products').insertOne(newProd);
        autoCreatedBySku.set(skuKey, newProd);
        createdProductsCount += 1;
      } catch {
        const fallback = await db
          .collection<Product>('products')
          .findOne({ owner_id: user.id, sku: skuKey });
        if (fallback) autoCreatedBySku.set(skuKey, fallback);
      }
    }
  }

  const requestedProductIds = Array.from(
    new Set(data.rows.map((r) => r.product_id).filter(Boolean))
  );

  const [marketplace, profile, products, existingOrders] = await Promise.all([
    db
      .collection<Marketplace>('marketplaces')
      .findOne({ id: data.marketplace_id, owner_id: user.id }),
    db.collection<BusinessProfile>('profiles').findOne({ id: user.id }),
    requestedProductIds.length > 0
      ? db
          .collection<Product>('products')
          .find({
            owner_id: user.id,
            id: { $in: requestedProductIds },
          })
          .toArray()
      : Promise.resolve([] as Product[]),
    db
      .collection<Order>('orders')
      .find(
        {
          owner_id: user.id,
          marketplace_id: data.marketplace_id,
          marketplace_order_id: {
            $in: data.rows.map((r) => r.marketplace_order_id),
          },
          is_deleted: { $ne: true },
        },
        { projection: { _id: 0, marketplace_order_id: 1 } }
      )
      .toArray(),
  ]);

  if (!marketplace) return { error: 'Marketplace not found' };

  const productMap = new Map(products.map((p) => [p.id, p]));
  const existingSet = new Set(existingOrders.map((o) => o.marketplace_order_id.toUpperCase()));
  const seenBatch = new Set<string>();
  const sellerStateCode = profile?.state_code || '27';

  let importedCount = 0;
  let skippedDuplicateCount = 0;
  const errors: string[] = [];

  for (const row of data.rows) {
    const key = row.marketplace_order_id.toUpperCase();
    if (existingSet.has(key) || seenBatch.has(key)) {
      skippedDuplicateCount += 1;
      continue;
    }
    seenBatch.add(key);

    const prod = row.product_id
      ? productMap.get(row.product_id)
      : autoCreatedBySku.get((row.new_sku_key || '').trim().toUpperCase());
    if (!prod) {
      errors.push(`Order ${row.marketplace_order_id}: SKU not found`);
      continue;
    }

    const packagingDirectCost = round2(
      Number(prod.default_packaging_cost || 0) * row.quantity
    );

    const isInterstate = Boolean(
      row.shipping_state_code && row.shipping_state_code !== sellerStateCode
    );
    const unitPrice = row.selling_price > 0 ? row.selling_price : Number(prod.selling_price || 0);
    const grossLine = round2(unitPrice * row.quantity);
    const gst = splitGstFromInclusive(grossLine, Number(prod.gst_rate || 0), isInterstate);

    // Compute default marketplace fees for the line
    const commission = round2(
      (grossLine * Number(marketplace.default_commission_pct || 0)) / 100 +
        Number(marketplace.default_commission_fixed || 0)
    );
    const forwardShipping = round2(Number(marketplace.default_forward_shipping || 0));
    const closingFee = round2(Number(marketplace.default_closing_fee || 0));
    const collectionFee = round2(Number(marketplace.default_collection_fee || 0));
    const otherMpFees = round2(Number(marketplace.default_other_charges || 0));
    const feeGst = round2(
      ((commission + forwardShipping + closingFee + collectionFee + otherMpFees) *
        Number(marketplace.gst_on_fees_rate || 18)) /
        100
    );
    const totalFees = commission + forwardShipping + closingFee + collectionFee + otherMpFees + feeGst;

    const orderId = crypto.randomUUID();
    const now = new Date().toISOString();
    const noteParts = [
      'Imported from shipping label PDF',
      row.courier ? `Courier: ${row.courier}` : '',
      row.awb ? `AWB: ${row.awb}` : '',
      row.payment_mode && row.payment_mode !== 'UNKNOWN' ? row.payment_mode : '',
    ].filter(Boolean);

    try {
      await db.collection('orders').insertOne({
        id: orderId,
        owner_id: user.id,
        internal_order_number: generateDocNumber('ORD'),
        marketplace_id: marketplace.id,
        marketplace_name: marketplace.name,
        marketplace_order_id: row.marketplace_order_id,
        order_date: row.order_date,
        order_status: data.initial_status === 'shipped' || data.initial_status === 'delivered' ? 'new' : data.initial_status,
        customer_name: row.customer_name,
        customer_reference: row.awb || '',
        shipping_address: row.shipping_address,
        shipping_city: row.shipping_city || row.shipping_state || '',
        shipping_state: row.shipping_state,
        shipping_state_code: row.shipping_state_code,
        shipping_pincode: row.shipping_pincode,
        courier: row.courier,
        awb: row.awb,
        invoice_number: row.invoice_number,
        payment_mode: row.payment_mode,
        last_delivery_check_at: null,
        next_reminder_date: null,
        is_interstate: isInterstate,
        warehouse_id: data.warehouse_id,
        settlement_status: 'unsettled',
        delivered_at: null,
        cancelled_at: null,
        order_notes: noteParts.join(' · '),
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
        skippedDuplicateCount += 1;
        continue;
      }
      errors.push(
        `Order ${row.marketplace_order_id}: ${err instanceof Error ? err.message : 'Insert failed'}`
      );
      continue;
    }

    await db.collection('order_items').insertOne({
      id: crypto.randomUUID(),
      owner_id: user.id,
      order_id: orderId,
      product_id: prod.id,
      sku: prod.sku,
      product_name: prod.product_name,
      quantity: row.quantity,
      selling_price: round2(unitPrice),
      discount: 0,
      taxable_value: gst.taxableValue,
      gst_rate: gst.gstRate,
      cgst_amount: gst.cgst,
      sgst_amount: gst.sgst,
      igst_amount: gst.igst,
      gst_amount: gst.totalGst,
      product_cost_snapshot: round2(Number(prod.purchase_cost || 0)),
      commission,
      forward_shipping_fee: forwardShipping,
      closing_fee: closingFee,
      collection_fee: collectionFee,
      other_marketplace_fees: otherMpFees,
      gst_on_marketplace_fees: feeGst,
      marketplace_fee_itc_eligible: false,
      other_direct_costs: packagingDirectCost,
      settlement_amount: round2(grossLine - totalFees),
      created_at: now,
    });

    if (data.initial_status === 'shipped' || data.initial_status === 'delivered') {
      try {
        await transitionOrderStatusTx(user.id, orderId, data.initial_status);
      } catch (err) {
        errors.push(
          `Order ${row.marketplace_order_id} created as New, stock transition failed: ${
            err instanceof Error ? err.message : 'Error'
          }`
        );
      }
    }

    importedCount += 1;
  }

  revalidatePath('/orders');
  revalidatePath('/products');
  revalidatePath('/inventory');
  revalidatePath('/dashboard');

  return {
    success: true,
    importedCount,
    createdProductsCount,
    skippedDuplicateCount,
    errors,
  };
}

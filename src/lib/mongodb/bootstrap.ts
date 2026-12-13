import type { Db } from 'mongodb';
import { computeInventoryFromMovements } from '@/lib/accounting/engine';
import { findAllClean } from './client';
import type { InventoryMovement, InventorySummary, Product } from '@/types/database';

export async function bootstrapUserDefaults(
  db: Db,
  userId: string,
  email: string,
  fullName: string = ''
): Promise<void> {
  const now = new Date().toISOString();

  await db.collection('profiles').updateOne(
    { id: userId },
    {
      $setOnInsert: {
        id: userId,
        business_name: 'My E-Commerce Store',
        owner_name: fullName,
        business_email: email,
        phone_number: '',
        business_address: '',
        state: 'Maharashtra',
        state_code: '27',
        gstin: '',
        financial_year_start_month: 4,
        default_currency: 'INR',
        allow_negative_stock: false,
        enable_stock_reservation: true,
        created_at: now,
        updated_at: now,
      },
    },
    { upsert: true }
  );

  await db.collection('warehouses').updateOne(
    { owner_id: userId, code: 'WH-01' },
    {
      $setOnInsert: {
        id: crypto.randomUUID(),
        owner_id: userId,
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
      },
    },
    { upsert: true }
  );

  const defaultMarketplaces = [
    {
      name: 'Meesho',
      slug: 'meesho',
      default_commission_pct: 0,
      default_commission_fixed: 0,
      default_forward_shipping: 0,
      default_closing_fee: 0,
      default_collection_fee: 0,
      default_return_shipping_fee: 0,
      default_rto_fee: 0,
      default_other_charges: 0,
      gst_on_fees_rate: 18,
    },
    {
      name: 'Flipkart',
      slug: 'flipkart',
      default_commission_pct: 12,
      default_commission_fixed: 0,
      default_forward_shipping: 45,
      default_closing_fee: 15,
      default_collection_fee: 15,
      default_return_shipping_fee: 60,
      default_rto_fee: 0,
      default_other_charges: 0,
      gst_on_fees_rate: 18,
    },
    {
      name: 'Amazon',
      slug: 'amazon',
      default_commission_pct: 15,
      default_commission_fixed: 0,
      default_forward_shipping: 50,
      default_closing_fee: 20,
      default_collection_fee: 0,
      default_return_shipping_fee: 65,
      default_rto_fee: 0,
      default_other_charges: 0,
      gst_on_fees_rate: 18,
    },
  ];

  for (const mp of defaultMarketplaces) {
    await db.collection('marketplaces').updateOne(
      { owner_id: userId, slug: mp.slug },
      {
        $setOnInsert: {
          id: crypto.randomUUID(),
          owner_id: userId,
          ...mp,
          is_active: true,
          notes: '',
          created_at: now,
          updated_at: now,
        },
      },
      { upsert: true }
    );
  }
}

export async function getInventoryStockSummaries(
  db: Db,
  ownerId: string,
  productIds?: string[]
): Promise<InventorySummary[]> {
  const productFilter: Record<string, unknown> = { owner_id: ownerId };
  const movementFilter: Record<string, unknown> = { owner_id: ownerId };

  if (productIds && productIds.length > 0) {
    productFilter.id = { $in: productIds };
    movementFilter.product_id = { $in: productIds };
  }

  const [products, movements] = await Promise.all([
    findAllClean<Product>(db, 'products', productFilter, { sku: 1 }),
    findAllClean<InventoryMovement>(db, 'inventory_movements', movementFilter),
  ]);

  return products.map((p) => {
    const ledger = computeInventoryFromMovements(p, movements);
    return {
      owner_id: ownerId,
      product_id: p.id,
      product_name: p.product_name,
      sku: p.sku,
      category: p.category,
      current_purchase_cost: p.purchase_cost,
      selling_price: p.selling_price,
      minimum_stock_alert: p.minimum_stock_alert,
      product_status: p.status,
      sellable_qty: ledger.sellableQty,
      damaged_qty: ledger.damagedQty,
      reserved_qty: ledger.reservedQty,
      missing_qty: ledger.missingQty,
      wrong_item_qty: ledger.wrongItemQty,
      available_qty: ledger.availableQty,
      average_cost: ledger.averageCost,
      sellable_value: ledger.sellableValue,
      damaged_value: ledger.damagedValue,
    };
  });
}

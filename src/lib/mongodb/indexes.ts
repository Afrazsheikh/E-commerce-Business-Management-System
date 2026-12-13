import type { Db } from 'mongodb';

export async function ensureMongoIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('profiles').createIndex({ id: 1 }, { unique: true }),
    db.collection('warehouses').createIndex({ owner_id: 1, code: 1 }, { unique: true }),
    db.collection('marketplaces').createIndex({ owner_id: 1, slug: 1 }, { unique: true }),
    db.collection('products').createIndex({ owner_id: 1, sku: 1 }, { unique: true }),
    db.collection('products').createIndex({ owner_id: 1, category: 1 }),
    db
      .collection('marketplace_listings')
      .createIndex({ owner_id: 1, product_id: 1, marketplace_id: 1 }, { unique: true }),
    db
      .collection('stock_purchases')
      .createIndex({ owner_id: 1, purchase_number: 1 }, { unique: true }),
    db.collection('stock_purchases').createIndex({ owner_id: 1, purchase_date: -1 }),
    db.collection('stock_purchase_items').createIndex({ owner_id: 1, purchase_id: 1 }),
    db.collection('inventory_movements').createIndex(
      { owner_id: 1, idempotency_key: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotency_key: { $type: 'string' } },
      }
    ),
    db
      .collection('inventory_movements')
      .createIndex({ owner_id: 1, product_id: 1, movement_date: -1 }),
    db
      .collection('orders')
      .createIndex({ owner_id: 1, marketplace_id: 1, marketplace_order_id: 1 }, { unique: true }),
    db
      .collection('orders')
      .createIndex({ owner_id: 1, internal_order_number: 1 }, { unique: true }),
    db.collection('orders').createIndex({ owner_id: 1, order_date: -1 }),
    db.collection('order_items').createIndex({ owner_id: 1, order_id: 1 }),
    db.collection('order_items').createIndex({ owner_id: 1, product_id: 1 }),
    db.collection('returns').createIndex({ owner_id: 1, return_number: 1 }, { unique: true }),
    db.collection('returns').createIndex({ owner_id: 1, order_id: 1 }),
    db.collection('return_items').createIndex({ owner_id: 1, return_id: 1 }),
    db
      .collection('return_claims')
      .createIndex({ owner_id: 1, return_item_id: 1 }, { unique: true }),
    db.collection('expenses').createIndex({ owner_id: 1, expense_number: 1 }, { unique: true }),
    db.collection('expenses').createIndex({ owner_id: 1, expense_date: -1 }),
    db
      .collection('settlements')
      .createIndex({ owner_id: 1, marketplace_id: 1, settlement_reference: 1 }, { unique: true }),
    db
      .collection('settlements')
      .createIndex({ owner_id: 1, settlement_number: 1 }, { unique: true }),
    db.collection('settlement_items').createIndex({ owner_id: 1, settlement_id: 1 }),
    db.collection('accounting_entries').createIndex(
      { owner_id: 1, idempotency_key: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotency_key: { $type: 'string' } },
      }
    ),
  ]);
}

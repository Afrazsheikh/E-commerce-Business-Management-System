import { getDb, getMongoClient } from './client';
import { round2 } from '@/lib/accounting/gst';
import type {
  BusinessProfile,
  InventoryMovement,
  Order,
  OrderItem,
  ReturnItem,
  ReturnRecord,
  StockPurchase,
  StockPurchaseItem,
} from '@/types/database';

export async function receivePurchaseTx(ownerId: string, purchaseId: string) {
  const client = await getMongoClient();
  const db = await getDb();
  const session = client.startSession();
  const now = new Date().toISOString();

  try {
    await session.withTransaction(async () => {
      const purchase = await db
        .collection<StockPurchase>('stock_purchases')
        .findOne({ id: purchaseId, owner_id: ownerId }, { session });

      if (!purchase) throw new Error('Purchase not found');
      if (purchase.receipt_status === 'received') return;
      if (purchase.receipt_status === 'cancelled') {
        throw new Error('Cannot receive a cancelled purchase');
      }

      await db.collection('stock_purchases').updateOne(
        { id: purchaseId, owner_id: ownerId },
        { $set: { receipt_status: 'received', received_at: now, updated_at: now } },
        { session }
      );

      const items = await db
        .collection<StockPurchaseItem>('stock_purchase_items')
        .find({ purchase_id: purchaseId, owner_id: ownerId }, { session })
        .toArray();

      for (const item of items) {
        const idempKey = `purchase_received:${item.id}`;
        await db.collection('inventory_movements').updateOne(
          { owner_id: ownerId, idempotency_key: idempKey },
          {
            $setOnInsert: {
              id: crypto.randomUUID(),
              owner_id: ownerId,
              product_id: item.product_id,
              sku: item.sku,
              warehouse_id: purchase.warehouse_id,
              movement_type: 'purchase_received',
              bucket: 'sellable',
              quantity_delta: item.quantity,
              unit_cost: round2(item.unit_cost),
              total_cost: round2(item.quantity * item.unit_cost),
              movement_date: purchase.purchase_date ? `${purchase.purchase_date}T00:00:00.000Z` : now,
              reference_type: 'purchase',
              reference_id: purchase.id,
              reference_code: purchase.purchase_number,
              idempotency_key: idempKey,
              reason: `Purchase received from ${purchase.supplier_name}`,
              notes: purchase.notes || '',
              created_at: now,
            },
          },
          { upsert: true, session }
        );

        await db.collection('products').updateOne(
          { id: item.product_id, owner_id: ownerId },
          { $set: { purchase_cost: round2(item.unit_cost), updated_at: now } },
          { session }
        );
      }

      // Auditable accounting entry
      const acctKey = `acct_purchase:${purchase.id}`;
      const existingEntry = await db
        .collection('accounting_entries')
        .findOne({ owner_id: ownerId, idempotency_key: acctKey }, { session });

      if (!existingEntry) {
        const entryId = crypto.randomUUID();
        await db.collection('accounting_entries').insertOne(
          {
            id: entryId,
            owner_id: ownerId,
            entry_date: purchase.purchase_date,
            reference_type: 'purchase_received',
            reference_id: purchase.id,
            idempotency_key: acctKey,
            description: `Stock purchase ${purchase.purchase_number} received from ${purchase.supplier_name}`,
            is_reversed: false,
            reversed_by_entry_id: null,
            created_at: now,
            updated_at: now,
          },
          { session }
        );

        const gstTotal = round2(
          Number(purchase.cgst_amount || 0) +
            Number(purchase.sgst_amount || 0) +
            Number(purchase.igst_amount || 0)
        );
        const lines = [
          {
            id: crypto.randomUUID(),
            owner_id: ownerId,
            entry_id: entryId,
            account_code: '1200',
            account_name: 'Inventory Asset',
            account_type: 'asset',
            debit: round2(purchase.subtotal_taxable),
            credit: 0,
            created_at: now,
          },
          {
            id: crypto.randomUUID(),
            owner_id: ownerId,
            entry_id: entryId,
            account_code: '2100',
            account_name: 'Accounts Payable / Cash',
            account_type: 'liability',
            debit: 0,
            credit: round2(purchase.total_amount),
            created_at: now,
          },
        ];

        if (gstTotal > 0) {
          lines.push({
            id: crypto.randomUUID(),
            owner_id: ownerId,
            entry_id: entryId,
            account_code: '1300',
            account_name: purchase.itc_eligible
              ? 'Input GST Receivable (ITC)'
              : 'Non-Recoverable Purchase GST',
            account_type: purchase.itc_eligible ? 'tax' : 'asset',
            debit: gstTotal,
            credit: 0,
            created_at: now,
          });
        }

        await db.collection('accounting_entry_lines').insertMany(lines, { session });
      }
    });
  } finally {
    await session.endSession();
  }
}

export async function transitionOrderStatusTx(
  ownerId: string,
  orderId: string,
  newStatus: string
) {
  const client = await getMongoClient();
  const db = await getDb();
  const session = client.startSession();
  const now = new Date().toISOString();

  try {
    await session.withTransaction(async () => {
      const profile = await db
        .collection<BusinessProfile>('profiles')
        .findOne({ id: ownerId }, { session });
      const order = await db
        .collection<Order>('orders')
        .findOne({ id: orderId, owner_id: ownerId }, { session });

      if (!order) throw new Error('Order not found');
      if (order.order_status === newStatus) return;

      const items = await db
        .collection<OrderItem>('order_items')
        .find({ order_id: orderId, owner_id: ownerId }, { session })
        .toArray();

      const allowNegative = Boolean(profile?.allow_negative_stock);
      const enableReservation = profile?.enable_stock_reservation ?? true;

      if (newStatus === 'shipped' && enableReservation) {
        for (const item of items) {
          const mvs = await db
            .collection<InventoryMovement>('inventory_movements')
            .find({ owner_id: ownerId, product_id: item.product_id }, { session })
            .toArray();

          const sellable = mvs
            .filter((m) => m.bucket === 'sellable')
            .reduce((s, m) => s + Number(m.quantity_delta || 0), 0);
          const reserved = mvs
            .filter((m) => m.bucket === 'reserved')
            .reduce((s, m) => s + Number(m.quantity_delta || 0), 0);
          const avail = sellable - reserved;

          if (!allowNegative && avail < item.quantity) {
            throw new Error(
              `Insufficient available stock for SKU ${item.sku} (available: ${avail}, required: ${item.quantity})`
            );
          }

          const idempKey = `reserve:${item.id}`;
          await db.collection('inventory_movements').updateOne(
            { owner_id: ownerId, idempotency_key: idempKey },
            {
              $setOnInsert: {
                id: crypto.randomUUID(),
                owner_id: ownerId,
                product_id: item.product_id,
                sku: item.sku,
                warehouse_id: order.warehouse_id,
                movement_type: 'stock_reserved',
                bucket: 'reserved',
                quantity_delta: item.quantity,
                unit_cost: item.product_cost_snapshot,
                total_cost: round2(item.quantity * item.product_cost_snapshot),
                movement_date: now,
                reference_type: 'order',
                reference_id: order.id,
                reference_code: order.internal_order_number,
                idempotency_key: idempKey,
                reason: `Stock reserved on shipment for ${order.marketplace_order_id}`,
                notes: '',
                created_at: now,
              },
            },
            { upsert: true, session }
          );
        }
      }

      if (newStatus === 'cancelled') {
        for (const item of items) {
          const resMvs = await db
            .collection<InventoryMovement>('inventory_movements')
            .find(
              {
                owner_id: ownerId,
                reference_type: 'order',
                reference_id: order.id,
                product_id: item.product_id,
                bucket: 'reserved',
              },
              { session }
            )
            .toArray();

          const reservedSum = resMvs.reduce((s, m) => s + Number(m.quantity_delta || 0), 0);
          if (reservedSum > 0) {
            const idempKey = `release_cancel:${item.id}`;
            await db.collection('inventory_movements').updateOne(
              { owner_id: ownerId, idempotency_key: idempKey },
              {
                $setOnInsert: {
                  id: crypto.randomUUID(),
                  owner_id: ownerId,
                  product_id: item.product_id,
                  sku: item.sku,
                  warehouse_id: order.warehouse_id,
                  movement_type: 'stock_released',
                  bucket: 'reserved',
                  quantity_delta: -reservedSum,
                  unit_cost: item.product_cost_snapshot,
                  total_cost: round2(reservedSum * item.product_cost_snapshot),
                  movement_date: now,
                  reference_type: 'order',
                  reference_id: order.id,
                  reference_code: order.internal_order_number,
                  idempotency_key: idempKey,
                  reason: 'Reserved stock released on cancellation',
                  notes: '',
                  created_at: now,
                },
              },
              { upsert: true, session }
            );
          }
        }
      }

      if (newStatus === 'delivered') {
        for (const item of items) {
          const resMvs = await db
            .collection<InventoryMovement>('inventory_movements')
            .find(
              {
                owner_id: ownerId,
                reference_type: 'order',
                reference_id: order.id,
                product_id: item.product_id,
                bucket: 'reserved',
              },
              { session }
            )
            .toArray();

          const reservedSum = resMvs.reduce((s, m) => s + Number(m.quantity_delta || 0), 0);
          if (reservedSum > 0) {
            const relKey = `release_deliv:${item.id}`;
            await db.collection('inventory_movements').updateOne(
              { owner_id: ownerId, idempotency_key: relKey },
              {
                $setOnInsert: {
                  id: crypto.randomUUID(),
                  owner_id: ownerId,
                  product_id: item.product_id,
                  sku: item.sku,
                  warehouse_id: order.warehouse_id,
                  movement_type: 'stock_released',
                  bucket: 'reserved',
                  quantity_delta: -reservedSum,
                  unit_cost: item.product_cost_snapshot,
                  total_cost: round2(reservedSum * item.product_cost_snapshot),
                  movement_date: now,
                  reference_type: 'order',
                  reference_id: order.id,
                  reference_code: order.internal_order_number,
                  idempotency_key: relKey,
                  reason: 'Reserved stock released on delivery',
                  notes: '',
                  created_at: now,
                },
              },
              { upsert: true, session }
            );
          }

          const sellableMvs = await db
            .collection<InventoryMovement>('inventory_movements')
            .find(
              { owner_id: ownerId, product_id: item.product_id, bucket: 'sellable' },
              { session }
            )
            .toArray();

          const sellableOnHand = sellableMvs.reduce((s, m) => s + Number(m.quantity_delta || 0), 0);
          if (!allowNegative && sellableOnHand < item.quantity) {
            throw new Error(
              `Insufficient sellable stock for SKU ${item.sku} (on hand: ${sellableOnHand}, required: ${item.quantity})`
            );
          }

          const delivKey = `delivered:${item.id}`;
          await db.collection('inventory_movements').updateOne(
            { owner_id: ownerId, idempotency_key: delivKey },
            {
              $setOnInsert: {
                id: crypto.randomUUID(),
                owner_id: ownerId,
                product_id: item.product_id,
                sku: item.sku,
                warehouse_id: order.warehouse_id,
                movement_type: 'delivered_sale',
                bucket: 'sellable',
                quantity_delta: -item.quantity,
                unit_cost: item.product_cost_snapshot,
                total_cost: round2(item.quantity * item.product_cost_snapshot),
                movement_date: order.order_date ? `${order.order_date}T00:00:00.000Z` : now,
                reference_type: 'order',
                reference_id: order.id,
                reference_code: order.internal_order_number,
                idempotency_key: delivKey,
                reason: `Order delivered (${order.marketplace_name} ${order.marketplace_order_id})`,
                notes: '',
                created_at: now,
              },
            },
            { upsert: true, session }
          );
        }
      }

      const updateFields: Record<string, unknown> = {
        order_status: newStatus,
        updated_at: now,
      };
      if (newStatus === 'delivered' && !order.delivered_at) {
        updateFields.delivered_at = now;
      }
      if (newStatus === 'cancelled' && !order.cancelled_at) {
        updateFields.cancelled_at = now;
      }

      await db
        .collection('orders')
        .updateOne({ id: orderId, owner_id: ownerId }, { $set: updateFields }, { session });
    });
  } finally {
    await session.endSession();
  }
}

export async function processReturnInspectionTx(
  ownerId: string,
  returnItemId: string,
  condition: 'good_resellable' | 'damaged' | 'wrong_product' | 'empty_box' | 'missing',
  wrongItemDesc: string = ''
) {
  const client = await getMongoClient();
  const db = await getDb();
  const session = client.startSession();
  const now = new Date().toISOString();

  try {
    await session.withTransaction(async () => {
      const retItem = await db
        .collection<ReturnItem>('return_items')
        .findOne({ id: returnItemId, owner_id: ownerId }, { session });

      if (!retItem) throw new Error('Return item not found');
      if (retItem.inventory_processed) return;

      const ret = await db
        .collection<ReturnRecord>('returns')
        .findOne({ id: retItem.return_id, owner_id: ownerId }, { session });
      if (!ret) throw new Error('Parent return record not found');

      const order = await db
        .collection<Order>('orders')
        .findOne({ id: ret.order_id, owner_id: ownerId }, { session });
      if (!order) throw new Error('Original order not found');

      let movementType = 'missing_stock';
      let bucket = 'missing';

      if (condition === 'good_resellable') {
        movementType = ret.return_type === 'rto' ? 'rto_received' : 'customer_return_received';
        bucket = 'sellable';
      } else if (condition === 'damaged') {
        movementType = 'damaged_stock';
        bucket = 'damaged';
      } else if (condition === 'wrong_product') {
        const wrongKey = `ret_wrong:${retItem.id}`;
        await db.collection('inventory_movements').updateOne(
          { owner_id: ownerId, idempotency_key: wrongKey },
          {
            $setOnInsert: {
              id: crypto.randomUUID(),
              owner_id: ownerId,
              product_id: retItem.product_id,
              sku: retItem.sku,
              warehouse_id: order.warehouse_id,
              movement_type: 'wrong_product_received',
              bucket: 'wrong_item',
              quantity_delta: retItem.return_quantity,
              unit_cost: 0,
              total_cost: 0,
              movement_date: now,
              reference_type: 'return',
              reference_id: ret.id,
              reference_code: ret.return_number,
              idempotency_key: wrongKey,
              reason: `Wrong item received instead of ${retItem.sku}`,
              notes: wrongItemDesc,
              created_at: now,
            },
          },
          { upsert: true, session }
        );
        movementType = 'missing_stock';
        bucket = 'missing';
      }

      const inspKey = `ret_insp:${retItem.id}`;
      await db.collection('inventory_movements').updateOne(
        { owner_id: ownerId, idempotency_key: inspKey },
        {
          $setOnInsert: {
            id: crypto.randomUUID(),
            owner_id: ownerId,
            product_id: retItem.product_id,
            sku: retItem.sku,
            warehouse_id: order.warehouse_id,
            movement_type: movementType,
            bucket,
            quantity_delta: retItem.return_quantity,
            unit_cost: retItem.product_cost_snapshot,
            total_cost: round2(retItem.return_quantity * retItem.product_cost_snapshot),
            movement_date: now,
            reference_type: 'return',
            reference_id: ret.id,
            reference_code: ret.return_number,
            idempotency_key: inspKey,
            reason: `Return inspected as ${condition}`,
            notes: wrongItemDesc,
            created_at: now,
          },
        },
        { upsert: true, session }
      );

      await db.collection('return_items').updateOne(
        { id: returnItemId, owner_id: ownerId },
        {
          $set: {
            product_condition: condition,
            wrong_item_description: wrongItemDesc,
            inventory_processed: true,
            inspected_at: now,
            updated_at: now,
          },
        },
        { session }
      );

      const remainingUnprocessed = await db
        .collection('return_items')
        .countDocuments(
          { return_id: ret.id, owner_id: ownerId, inventory_processed: false },
          { session }
        );

      if (remainingUnprocessed === 0) {
        await db.collection('returns').updateOne(
          { id: ret.id, owner_id: ownerId },
          {
            $set: {
              inspection_status: 'inspected',
              physical_received_date: ret.physical_received_date || now.slice(0, 10),
              updated_at: now,
            },
          },
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }
}

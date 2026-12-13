'use server';

import { revalidatePath } from 'next/cache';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import type { Order, ReturnRecord } from '@/types/database';

function revalidateAllCorePaths() {
  revalidatePath('/dashboard');
  revalidatePath('/products');
  revalidatePath('/inventory');
  revalidatePath('/inventory/history');
  revalidatePath('/purchases');
  revalidatePath('/orders');
  revalidatePath('/delivery-check');
  revalidatePath('/returns');
  revalidatePath('/claims');
  revalidatePath('/expenses');
  revalidatePath('/settlements');
  revalidatePath('/profit-loss');
  revalidatePath('/reports');
}

export async function deleteProductAction(productId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const [orderItemCount, purchaseItemCount] = await Promise.all([
    db.collection('order_items').countDocuments({ owner_id: user.id, product_id: productId }),
    db
      .collection('stock_purchase_items')
      .countDocuments({ owner_id: user.id, product_id: productId }),
  ]);

  if (orderItemCount > 0 || purchaseItemCount > 0) {
    return {
      error: `This SKU is used in ${orderItemCount} order item(s) and ${purchaseItemCount} purchase(s). Delete those first or Archive the SKU instead.`,
    };
  }

  await Promise.all([
    db.collection('inventory_movements').deleteMany({ owner_id: user.id, product_id: productId }),
    db.collection('marketplace_listings').deleteMany({ owner_id: user.id, product_id: productId }),
    db.collection('products').deleteOne({ owner_id: user.id, id: productId }),
  ]);

  revalidateAllCorePaths();
  return { success: true };
}

export async function deleteOrderAction(orderId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const order = await db
    .collection<Order>('orders')
    .findOne({ owner_id: user.id, id: orderId });
  if (!order) return { error: 'Order not found' };

  // Clean up any returns linked to this order as well
  const linkedReturns = await db
    .collection<ReturnRecord>('returns')
    .find({ owner_id: user.id, order_id: orderId })
    .toArray();
  const returnIds = linkedReturns.map((r) => r.id);

  if (returnIds.length > 0) {
    await Promise.all([
      db.collection('return_claims').deleteMany({ owner_id: user.id, return_id: { $in: returnIds } }),
      db.collection('return_items').deleteMany({ owner_id: user.id, return_id: { $in: returnIds } }),
      db.collection('inventory_movements').deleteMany({
        owner_id: user.id,
        reference_type: 'return',
        reference_id: { $in: returnIds },
      }),
      db.collection('returns').deleteMany({ owner_id: user.id, id: { $in: returnIds } }),
    ]);
  }

  await Promise.all([
    db.collection('inventory_movements').deleteMany({
      owner_id: user.id,
      reference_type: 'order',
      reference_id: orderId,
    }),
    db.collection('settlement_items').deleteMany({ owner_id: user.id, order_id: orderId }),
    db.collection('order_items').deleteMany({ owner_id: user.id, order_id: orderId }),
    db.collection('orders').deleteOne({ owner_id: user.id, id: orderId }),
  ]);

  revalidateAllCorePaths();
  return { success: true };
}

export async function deletePurchaseAction(purchaseId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const acctEntries = await db
    .collection('accounting_entries')
    .find({ owner_id: user.id, reference_id: purchaseId })
    .toArray();
  const entryIds = acctEntries.map((e) => e.id).filter(Boolean);

  await Promise.all([
    db.collection('inventory_movements').deleteMany({
      owner_id: user.id,
      reference_type: 'purchase',
      reference_id: purchaseId,
    }),
    entryIds.length > 0
      ? db
          .collection('accounting_entry_lines')
          .deleteMany({ owner_id: user.id, entry_id: { $in: entryIds } })
      : Promise.resolve(),
    db.collection('accounting_entries').deleteMany({ owner_id: user.id, reference_id: purchaseId }),
    db.collection('stock_purchase_items').deleteMany({ owner_id: user.id, purchase_id: purchaseId }),
    db.collection('stock_purchases').deleteOne({ owner_id: user.id, id: purchaseId }),
  ]);

  revalidateAllCorePaths();
  return { success: true };
}

export async function deleteReturnAction(returnId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const ret = await db
    .collection<ReturnRecord>('returns')
    .findOne({ owner_id: user.id, id: returnId });
  if (!ret) return { error: 'Return record not found' };

  await Promise.all([
    db.collection('inventory_movements').deleteMany({
      owner_id: user.id,
      reference_type: 'return',
      reference_id: returnId,
    }),
    db.collection('return_claims').deleteMany({ owner_id: user.id, return_id: returnId }),
    db.collection('return_items').deleteMany({ owner_id: user.id, return_id: returnId }),
    db.collection('returns').deleteOne({ owner_id: user.id, id: returnId }),
  ]);

  // Restore order status cleanly if no other returns exist for that order
  const remainingReturns = await db
    .collection('returns')
    .countDocuments({ owner_id: user.id, order_id: ret.order_id });
  if (remainingReturns === 0) {
    const revertedStatus = ret.return_type === 'rto' ? 'shipped' : 'delivered';
    await db
      .collection('orders')
      .updateOne(
        { owner_id: user.id, id: ret.order_id },
        { $set: { order_status: revertedStatus, updated_at: new Date().toISOString() } }
      );
  }

  revalidateAllCorePaths();
  return { success: true };
}

export async function deleteClaimAction(claimId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  await db.collection('return_claims').deleteOne({ owner_id: user.id, id: claimId });
  revalidateAllCorePaths();
  return { success: true };
}

export async function deleteExpenseAction(expenseId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  await db.collection('expenses').deleteOne({ owner_id: user.id, id: expenseId });
  revalidateAllCorePaths();
  return { success: true };
}

export async function deleteSettlementAction(settlementId: string) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return { error: 'Unauthorized' };

  const items = await db
    .collection<{ order_id?: string }>('settlement_items')
    .find({ owner_id: user.id, settlement_id: settlementId })
    .toArray();
  const orderIds = items.map((i) => i.order_id).filter((id): id is string => Boolean(id));

  if (orderIds.length > 0) {
    await db
      .collection('orders')
      .updateMany(
        { owner_id: user.id, id: { $in: orderIds } },
        { $set: { settlement_status: 'unsettled', updated_at: new Date().toISOString() } }
      );
  }

  await Promise.all([
    db.collection('settlement_items').deleteMany({ owner_id: user.id, settlement_id: settlementId }),
    db.collection('settlements').deleteOne({ owner_id: user.id, id: settlementId }),
  ]);

  revalidateAllCorePaths();
  return { success: true };
}

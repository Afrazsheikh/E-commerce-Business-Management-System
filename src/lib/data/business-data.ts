import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { getInventoryStockSummaries } from '@/lib/mongodb/bootstrap';
import type {
  Expense,
  InventoryMovement,
  InventorySummary,
  Marketplace,
  Order,
  OrderItem,
  Product,
  ReturnClaim,
  ReturnItem,
  ReturnRecord,
  Settlement,
  StockPurchase,
} from '@/types/database';

export interface FullBusinessDataset {
  userId: string;
  marketplaces: Marketplace[];
  products: Product[];
  inventorySummary: InventorySummary[];
  movements: InventoryMovement[];
  purchases: StockPurchase[];
  orders: Order[];
  orderItems: OrderItem[];
  returns: ReturnRecord[];
  returnItems: ReturnItem[];
  claims: ReturnClaim[];
  expenses: Expense[];
  settlements: Settlement[];
}

export async function loadBusinessDataset(options?: {
  includePurchases?: boolean;
}): Promise<FullBusinessDataset | null> {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) return null;

  const includePurchases = options?.includePurchases ?? true;

  const [
    marketplaces,
    products,
    inventorySummary,
    movements,
    purchases,
    orders,
    orderItems,
    returns,
    returnItems,
    claims,
    expenses,
    settlements,
  ] = await Promise.all([
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }, { name: 1 }),
    findAllClean<Product>(db, 'products', { owner_id: user.id }, { sku: 1 }),
    getInventoryStockSummaries(db, user.id),
    findAllClean<InventoryMovement>(
      db,
      'inventory_movements',
      { owner_id: user.id, movement_type: 'stock_write_off' },
      { movement_date: -1 }
    ),
    includePurchases
      ? findAllClean<StockPurchase>(
          db,
          'stock_purchases',
          { owner_id: user.id },
          { purchase_date: -1 }
        )
      : Promise.resolve([] as StockPurchase[]),
    findAllClean<Order>(
      db,
      'orders',
      { owner_id: user.id, is_deleted: { $ne: true } },
      { order_date: -1 }
    ),
    findAllClean<OrderItem>(db, 'order_items', { owner_id: user.id }),
    findAllClean<ReturnRecord>(db, 'returns', { owner_id: user.id }, { return_date: -1 }),
    findAllClean<ReturnItem>(db, 'return_items', { owner_id: user.id }),
    findAllClean<ReturnClaim>(db, 'return_claims', { owner_id: user.id }, { created_at: -1 }),
    findAllClean<Expense>(db, 'expenses', { owner_id: user.id }, { expense_date: -1 }),
    findAllClean<Settlement>(db, 'settlements', { owner_id: user.id }, { settlement_date: -1 }),
  ]);

  return {
    userId: user.id,
    marketplaces,
    products,
    inventorySummary,
    movements,
    purchases,
    orders,
    orderItems,
    returns,
    returnItems,
    claims,
    expenses,
    settlements,
  };
}

import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { PurchasesClient } from '@/components/purchases/purchases-client';
import type { Product, StockPurchase, StockPurchaseItem, Warehouse } from '@/types/database';

export default async function PurchasesPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [purchases, purchaseItems, products, warehouses] = await Promise.all([
    findAllClean<StockPurchase>(db, 'stock_purchases', { owner_id: user.id }, { purchase_date: -1 }),
    findAllClean<StockPurchaseItem>(db, 'stock_purchase_items', { owner_id: user.id }),
    findAllClean<Product>(
      db,
      'products',
      { owner_id: user.id, status: { $ne: 'archived' } },
      { sku: 1 }
    ),
    findAllClean<Warehouse>(db, 'warehouses', { owner_id: user.id }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Stock Purchases</h1>
        <p className="text-sm text-slate-500">
          Record supplier invoices with CGST/SGST/IGST. Stock increases only when a purchase is marked as Received.
        </p>
      </div>

      <PurchasesClient
        purchases={purchases}
        purchaseItems={purchaseItems}
        products={products}
        warehouses={warehouses}
      />
    </div>
  );
}

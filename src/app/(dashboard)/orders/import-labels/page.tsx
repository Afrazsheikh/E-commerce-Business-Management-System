import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { ImportLabelsClient } from '@/components/orders/import-labels-client';
import type { Marketplace, Product, Warehouse } from '@/types/database';

export default async function ImportLabelsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [marketplaces, products, warehouses] = await Promise.all([
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }, { name: 1 }),
    findAllClean<Product>(
      db,
      'products',
      { owner_id: user.id, status: { $ne: 'archived' } },
      { sku: 1 }
    ),
    findAllClean<Warehouse>(db, 'warehouses', { owner_id: user.id, is_active: true }),
  ]);

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <Link
          href="/orders"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Orders
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Bulk PDF Order Import
        </h1>
        <p className="text-sm text-slate-500">
          Upload one bulk shipping label PDF containing dozens or hundreds of orders (or drop multiple PDFs). Every single order is extracted automatically in your browser, never stored as a bulky PDF, with duplicate order protection and auto-SKU creation.
        </p>
      </div>

      <ImportLabelsClient
        marketplaces={marketplaces}
        products={products}
        warehouses={warehouses}
      />
    </div>
  );
}

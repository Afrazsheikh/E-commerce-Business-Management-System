import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { getInventoryStockSummaries } from '@/lib/mongodb/bootstrap';
import { Button } from '@/components/ui/button';
import { ProductsClient } from '@/components/products/products-client';
import type { Product } from '@/types/database';

export default async function ProductsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [products, stockSummary] = await Promise.all([
    findAllClean<Product>(db, 'products', { owner_id: user.id }, { created_at: -1 }),
    getInventoryStockSummaries(db, user.id),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Products & SKUs</h1>
          <p className="text-sm text-slate-500">
            Manage product master, multi-SKU variants, HSN codes, GST rates, and purchase costs.
          </p>
        </div>
        <Button asChild variant="primary">
          <Link href="/products/new">
            <Plus className="h-4 w-4" />
            Add Product / SKU
          </Link>
        </Button>
      </div>

      <ProductsClient products={products} stockSummary={stockSummary} />
    </div>
  );
}

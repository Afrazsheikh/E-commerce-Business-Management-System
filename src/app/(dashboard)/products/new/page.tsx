import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ProductForm } from '@/components/products/product-form';

export default function NewProductPage() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Products
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Add New Product / SKU</h1>
        <p className="text-sm text-slate-500">
          Create an individual SKU with GST rate, purchase cost, selling price, and opening stock.
        </p>
      </div>
      <ProductForm mode="create" />
    </div>
  );
}

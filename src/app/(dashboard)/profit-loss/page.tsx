import { redirect } from 'next/navigation';
import { loadBusinessDataset } from '@/lib/data/business-data';
import { ProfitLossClient } from '@/components/profit-loss/profit-loss-client';

export default async function ProfitLossPage() {
  const dataset = await loadBusinessDataset({ includePurchases: false });
  if (!dataset) redirect('/login');

  return <ProfitLossClient dataset={dataset} />;
}

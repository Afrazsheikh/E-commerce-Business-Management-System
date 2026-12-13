import { redirect } from 'next/navigation';
import { loadBusinessDataset } from '@/lib/data/business-data';
import { DashboardClient } from '@/components/dashboard/dashboard-client';

export default async function DashboardPage() {
  const dataset = await loadBusinessDataset({ includePurchases: false });
  if (!dataset) redirect('/login');

  return <DashboardClient dataset={dataset} />;
}

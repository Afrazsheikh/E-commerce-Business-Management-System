import { redirect } from 'next/navigation';
import { loadBusinessDataset } from '@/lib/data/business-data';
import { ReportsClient } from '@/components/reports/reports-client';

export default async function ReportsPage() {
  const dataset = await loadBusinessDataset();
  if (!dataset) redirect('/login');

  return <ReportsClient dataset={dataset} />;
}

import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { ClaimsClient } from '@/components/claims/claims-client';
import type { Marketplace, ReturnClaim, ReturnRecord } from '@/types/database';

export default async function ClaimsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const [claims, returns, marketplaces] = await Promise.all([
    findAllClean<ReturnClaim>(db, 'return_claims', { owner_id: user.id }, { created_at: -1 }),
    findAllClean<ReturnRecord>(db, 'returns', { owner_id: user.id }),
    findAllClean<Marketplace>(db, 'marketplaces', { owner_id: user.id }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Marketplace Claims & Recoveries
        </h1>
        <p className="text-sm text-slate-500">
          Track SPF / Safe-T claims for damaged, wrong, or empty-box returns. Pending claims are excluded from P&L until recovered.
        </p>
      </div>

      <ClaimsClient claims={claims} returns={returns} marketplaces={marketplaces} />
    </div>
  );
}

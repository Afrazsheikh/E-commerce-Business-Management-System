import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { bootstrapUserDefaults } from '@/lib/mongodb/bootstrap';
import { MarketplaceSettingsClient } from '@/components/settings/marketplace-settings-client';
import type { Marketplace } from '@/types/database';

export default async function MarketplaceSettingsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  let marketplaces = await findAllClean<Marketplace>(
    db,
    'marketplaces',
    { owner_id: user.id },
    { name: 1 }
  );

  if (marketplaces.length === 0) {
    await bootstrapUserDefaults(db, user.id, user.email, user.full_name);
    marketplaces = await findAllClean<Marketplace>(
      db,
      'marketplaces',
      { owner_id: user.id },
      { name: 1 }
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Marketplace Configurations
        </h1>
        <p className="text-sm text-slate-500">
          Configure default fee templates for Meesho, Flipkart & Amazon. You can always override any fee on individual orders or returns.
        </p>
      </div>
      <MarketplaceSettingsClient marketplaces={marketplaces} />
    </div>
  );
}

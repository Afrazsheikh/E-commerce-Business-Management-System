import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { bootstrapUserDefaults } from '@/lib/mongodb/bootstrap';
import { WarehouseSettingsClient } from '@/components/settings/warehouse-settings-client';
import type { Warehouse } from '@/types/database';

export default async function WarehouseSettingsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  let warehouses = await findAllClean<Warehouse>(
    db,
    'warehouses',
    { owner_id: user.id },
    { is_default: -1 }
  );

  if (warehouses.length === 0) {
    await bootstrapUserDefaults(db, user.id, user.email, user.full_name);
    warehouses = await findAllClean<Warehouse>(
      db,
      'warehouses',
      { owner_id: user.id },
      { is_default: -1 }
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Warehouse Settings</h1>
        <p className="text-sm text-slate-500">
          Configure your primary warehouse location and state code used for GST calculations.
        </p>
      </div>
      <WarehouseSettingsClient warehouses={warehouses} />
    </div>
  );
}

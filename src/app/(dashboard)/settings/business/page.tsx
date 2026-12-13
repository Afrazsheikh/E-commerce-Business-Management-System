import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findOneClean } from '@/lib/mongodb/client';
import { BusinessSettingsForm } from '@/components/settings/business-settings-form';
import type { BusinessProfile } from '@/types/database';

export default async function BusinessSettingsPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const profile = await findOneClean<BusinessProfile>(db, 'profiles', { id: user.id });

  const initial: BusinessProfile = profile ?? {
    id: user.id,
    business_name: 'My E-Commerce Store',
    owner_name: user.full_name || '',
    business_email: user.email,
    phone_number: '',
    business_address: '',
    state: 'Maharashtra',
    state_code: '27',
    gstin: '',
    financial_year_start_month: 4,
    default_currency: 'INR',
    allow_negative_stock: false,
    enable_stock_reservation: true,
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Business & GST Profile</h1>
        <p className="text-sm text-slate-500">
          Used for CGST/SGST vs IGST calculation, financial year boundaries, and stock ledger rules.
        </p>
      </div>
      <BusinessSettingsForm initial={initial} />
    </div>
  );
}

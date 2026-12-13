import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findOneClean } from '@/lib/mongodb/client';
import { AppShell } from '@/components/layout/app-shell';
import type { BusinessProfile } from '@/types/database';

export default async function DashboardGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) {
    redirect('/login');
  }

  const profile = await findOneClean<BusinessProfile>(db, 'profiles', { id: user.id });

  return (
    <AppShell profile={profile} userEmail={user.email}>
      {children}
    </AppShell>
  );
}

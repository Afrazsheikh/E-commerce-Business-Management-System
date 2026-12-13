'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  LayoutDashboard,
  Package,
  Boxes,
  ShoppingBag,
  ShoppingCart,
  RotateCcw,
  ShieldAlert,
  Landmark,
  ReceiptIndianRupee,
  TrendingUp,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  Store,
  FileUp,
  BellRing,
} from 'lucide-react';
import { toast } from 'sonner';
import { signOutAction } from '@/lib/actions/auth';
import { cn } from '@/lib/utils';
import type { BusinessProfile } from '@/types/database';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/products', label: 'Products', icon: Package },
  { href: '/inventory', label: 'Inventory', icon: Boxes },
  { href: '/purchases', label: 'Purchases', icon: ShoppingBag },
  { href: '/orders', label: 'Orders', icon: ShoppingCart },
  { href: '/orders/import-labels', label: 'Upload Labels PDF', icon: FileUp },
  { href: '/delivery-check', label: 'Delivery Check (4d)', icon: BellRing },
  { href: '/returns', label: 'Returns & RTO', icon: RotateCcw },
  { href: '/claims', label: 'Claims', icon: ShieldAlert },
  { href: '/settlements', label: 'Settlements', icon: Landmark },
  { href: '/expenses', label: 'Expenses', icon: ReceiptIndianRupee },
  { href: '/profit-loss', label: 'Profit & Loss', icon: TrendingUp },
  { href: '/reports', label: 'Reports', icon: FileBarChart2 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

interface AppShellProps {
  profile: BusinessProfile | null;
  userEmail: string;
  children: React.ReactNode;
}

export function AppShell({ profile, userEmail, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navState, setNavState] = useState<{ from: string; to: string } | null>(null);
  const navigatingTo = navState && navState.from === pathname ? navState.to : null;

  async function handleLogout() {
    await signOutAction();
    toast.success('Signed out');
    router.push('/login');
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex h-16 items-center justify-between px-4 border-b border-slate-800/80">
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
          <div className="h-8 w-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
            <Store className="h-4 w-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate">
              {profile?.business_name || 'VyaparLedger'}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {profile?.gstin ? `GSTIN: ${profile.gstin}` : 'INR (₹) Seller Suite'}
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isTarget = navigatingTo === item.href;
          const active =
            isTarget ||
            (!navigatingTo &&
              (pathname === item.href ||
                (item.href !== '/dashboard' &&
                  !(item.href === '/orders' && pathname.startsWith('/orders/import-labels')) &&
                  pathname.startsWith(item.href + '/'))));
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={() => {
                setMobileOpen(false);
                if (pathname !== item.href) setNavState({ from: pathname, to: item.href });
              }}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white'
              )}
            >
              <Icon className={cn('h-4 w-4 shrink-0', isTarget && 'animate-pulse')} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 p-3 space-y-2">
        <div className="px-2 py-1">
          <p className="text-xs font-medium text-white truncate">
            {profile?.owner_name || 'Seller Owner'}
          </p>
          <p className="text-[11px] text-slate-400 truncate">{userEmail}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-red-400 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {navigatingTo && (
        <div className="fixed top-0 inset-x-0 z-50 h-0.5 bg-blue-100 overflow-hidden no-print">
          <div className="h-full w-1/2 bg-blue-600 animate-pulse" />
        </div>
      )}
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 no-print">
        <div className="fixed inset-y-0 left-0 w-64">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-64 shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 backdrop-blur px-4 lg:px-6 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="hidden sm:inline font-medium text-slate-700">
                {profile?.business_name || 'Seller Business'}
              </span>
              {profile?.state && (
                <span className="hidden md:inline rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600">
                  {profile.state} ({profile.state_code})
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/orders/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
            >
              + New Order
            </Link>
            <Link
              href="/returns/new"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              + Log Return / RTO
            </Link>
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1600px] w-full mx-auto min-w-0">
          {children}
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav className="fixed bottom-0 inset-x-0 z-40 lg:hidden border-t border-slate-200 bg-white/95 backdrop-blur grid grid-cols-5 h-16 px-1 no-print">
          {[
            { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
            { href: '/orders', label: 'Orders', icon: ShoppingCart },
            { href: '/inventory', label: 'Stock', icon: Boxes },
            { href: '/returns', label: 'Returns', icon: RotateCcw },
            { href: '/profit-loss', label: 'P&L', icon: TrendingUp },
          ].map((tab) => {
            const Icon = tab.icon;
            const active =
              pathname === tab.href ||
              (tab.href !== '/dashboard' && pathname.startsWith(tab.href + '/'));
            return (
              <Link
                key={tab.href}
                href={tab.href}
                prefetch={true}
                onClick={() => {
                  if (pathname !== tab.href) setNavState({ from: pathname, to: tab.href });
                }}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  active ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

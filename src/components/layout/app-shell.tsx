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
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { signOutAction } from '@/lib/actions/auth';
import { cn } from '@/lib/utils';
import type { BusinessProfile } from '@/types/database';

interface NavGroup {
  title: string;
  items: {
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, iconColor: 'text-blue-400' },
      { href: '/profit-loss', label: 'Profit & Loss', icon: TrendingUp, iconColor: 'text-emerald-400' },
      { href: '/reports', label: 'Reports & GST', icon: FileBarChart2, iconColor: 'text-violet-400' },
    ],
  },
  {
    title: 'Daily Operations',
    items: [
      { href: '/orders/import-labels', label: 'Upload Labels PDF', icon: FileUp, iconColor: 'text-sky-400' },
      { href: '/delivery-check', label: 'Delivery Check (4d)', icon: BellRing, iconColor: 'text-amber-400' },
      { href: '/orders', label: 'Orders', icon: ShoppingCart, iconColor: 'text-indigo-400' },
      { href: '/returns', label: 'Returns & RTO', icon: RotateCcw, iconColor: 'text-rose-400' },
      { href: '/claims', label: 'Claims', icon: ShieldAlert, iconColor: 'text-orange-400' },
    ],
  },
  {
    title: 'Catalog & Money',
    items: [
      { href: '/products', label: 'Products & SKUs', icon: Package, iconColor: 'text-cyan-400' },
      { href: '/inventory', label: 'Inventory', icon: Boxes, iconColor: 'text-teal-400' },
      { href: '/purchases', label: 'Purchases', icon: ShoppingBag, iconColor: 'text-lime-400' },
      { href: '/expenses', label: 'Expenses', icon: ReceiptIndianRupee, iconColor: 'text-pink-400' },
      { href: '/settlements', label: 'Settlements', icon: Landmark, iconColor: 'text-emerald-400' },
    ],
  },
  {
    title: 'Setup',
    items: [
      { href: '/settings', label: 'Settings', icon: Settings, iconColor: 'text-slate-400' },
    ],
  },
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

  const initials = (profile?.owner_name || userEmail || 'SL')
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join('');

  const sidebarContent = (
    <div className="flex h-full flex-col bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 text-slate-200 border-r border-slate-800/80">
      <div className="flex h-16 items-center justify-between px-4 border-b border-slate-800/80">
        <Link
          href="/dashboard"
          className="flex items-center gap-3 min-w-0"
          onClick={() => setMobileOpen(false)}
        >
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shrink-0 shadow-md shadow-blue-600/25">
            <Store className="h-4.5 w-4.5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate tracking-tight">
              {profile?.business_name || 'VyaparLedger'}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {profile?.gstin ? `GSTIN: ${profile.gstin}` : 'INR ₹ · Seller Suite'}
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              {group.title}
            </p>
            {group.items.map((item) => {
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
                    'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all',
                    active
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/30'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      active ? 'text-white' : item.iconColor,
                      isTarget && 'animate-pulse'
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-800/80 p-3 space-y-2 bg-slate-950/40">
        <div className="flex items-center gap-2.5 px-2 py-1">
          <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {profile?.owner_name || 'Seller Owner'}
            </p>
            <p className="text-[11px] text-slate-400 truncate">{userEmail}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-300 hover:bg-rose-500/10 hover:text-rose-400 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f4f7fb]">
      {navigatingTo && (
        <div className="fixed top-0 inset-x-0 z-50 h-0.5 bg-indigo-100 overflow-hidden no-print">
          <div className="h-full w-1/2 bg-gradient-to-r from-blue-600 to-indigo-600 animate-pulse" />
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
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white/90 backdrop-blur-md px-3.5 sm:px-6 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-xl p-2 text-slate-700 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-sm text-slate-800 truncate">
                {profile?.business_name || 'VyaparLedger'}
              </span>
              {profile?.state && (
                <span className="hidden md:inline-flex items-center rounded-full bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                  {profile.state} ({profile.state_code})
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/orders/import-labels"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:from-blue-700 hover:to-indigo-700 transition-all"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">Label PDF</span>
            </Link>
            <Link
              href="/delivery-check"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
            >
              <BellRing className="h-3.5 w-3.5 text-amber-600" />
              Delivery Check
            </Link>
            <Link
              href="/orders/new"
              className="hidden md:inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Manual Order
            </Link>
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1600px] w-full mx-auto min-w-0">
          {children}
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav className="fixed bottom-0 inset-x-0 z-40 lg:hidden border-t border-slate-200/90 bg-white/95 backdrop-blur-md grid grid-cols-5 h-16 px-1 no-print shadow-[0_-4px_12px_rgba(15,23,42,0.04)]">
          {[
            { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
            { href: '/orders/import-labels', label: 'PDF', icon: FileUp },
            { href: '/delivery-check', label: 'Check', icon: BellRing },
            { href: '/orders', label: 'Orders', icon: ShoppingCart },
            { href: '/profit-loss', label: 'P&L', icon: TrendingUp },
          ].map((tab) => {
            const Icon = tab.icon;
            const isTarget = navigatingTo === tab.href;
            const active =
              isTarget ||
              (!navigatingTo &&
                (pathname === tab.href ||
                  (tab.href !== '/dashboard' &&
                    !(tab.href === '/orders' && pathname.startsWith('/orders/import-labels')) &&
                    pathname.startsWith(tab.href + '/'))));
            return (
              <Link
                key={tab.href}
                href={tab.href}
                prefetch={true}
                onClick={() => {
                  if (pathname !== tab.href) setNavState({ from: pathname, to: tab.href });
                }}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors',
                  active ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-900'
                )}
              >
                {active && (
                  <span className="absolute top-0 h-0.5 w-8 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600" />
                )}
                <div
                  className={cn(
                    'rounded-lg p-1 transition-colors',
                    active && 'bg-indigo-50'
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

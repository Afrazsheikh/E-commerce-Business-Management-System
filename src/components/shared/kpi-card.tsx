import { cn } from '@/lib/utils';

interface KpiCardProps {
  title: string;
  value: string;
  subtitle?: string;
  tone?: 'default' | 'profit' | 'loss' | 'pending' | 'sales';
  icon?: React.ReactNode;
}

const toneClasses: Record<NonNullable<KpiCardProps['tone']>, string> = {
  default: 'text-slate-900',
  profit: 'text-emerald-600',
  loss: 'text-rose-600',
  pending: 'text-amber-600',
  sales: 'text-indigo-600',
};

const iconBgClasses: Record<NonNullable<KpiCardProps['tone']>, string> = {
  default: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200/70',
  profit: 'bg-gradient-to-br from-emerald-50 to-teal-100 text-emerald-600 ring-1 ring-emerald-200/70',
  loss: 'bg-gradient-to-br from-rose-50 to-red-100 text-rose-600 ring-1 ring-rose-200/70',
  pending: 'bg-gradient-to-br from-amber-50 to-orange-100 text-amber-600 ring-1 ring-amber-200/70',
  sales: 'bg-gradient-to-br from-blue-50 to-indigo-100 text-indigo-600 ring-1 ring-indigo-200/70',
};

const accentBarClasses: Record<NonNullable<KpiCardProps['tone']>, string> = {
  default: 'bg-slate-300',
  profit: 'bg-gradient-to-r from-emerald-500 to-teal-500',
  loss: 'bg-gradient-to-r from-rose-500 to-red-500',
  pending: 'bg-gradient-to-r from-amber-500 to-orange-500',
  sales: 'bg-gradient-to-r from-blue-500 to-indigo-500',
};

export function KpiCard({ title, value, subtitle, tone = 'default', icon }: KpiCardProps) {
  return (
    <div className="relative overflow-hidden min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md">
      <div className={cn('absolute top-0 inset-x-0 h-1', accentBarClasses[tone])} />
      <div className="flex items-start justify-between gap-2 pt-0.5">
        <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 leading-tight">
          {title}
        </p>
        {icon && (
          <div className={cn('rounded-xl p-2 shrink-0', iconBgClasses[tone])}>{icon}</div>
        )}
      </div>
      <p
        className={cn(
          'mt-2 text-lg sm:text-2xl font-bold tracking-tight tabular-nums truncate',
          toneClasses[tone]
        )}
        title={value}
      >
        {value}
      </p>
      {subtitle && (
        <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">{subtitle}</p>
      )}
    </div>
  );
}

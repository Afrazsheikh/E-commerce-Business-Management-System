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
  loss: 'text-red-600',
  pending: 'text-amber-600',
  sales: 'text-blue-600',
};

const iconBgClasses: Record<NonNullable<KpiCardProps['tone']>, string> = {
  default: 'bg-slate-100 text-slate-700',
  profit: 'bg-emerald-50 text-emerald-600',
  loss: 'bg-red-50 text-red-600',
  pending: 'bg-amber-50 text-amber-600',
  sales: 'bg-blue-50 text-blue-600',
};

export function KpiCard({ title, value, subtitle, tone = 'default', icon }: KpiCardProps) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
        {icon && (
          <div className={cn('rounded-lg p-2 shrink-0', iconBgClasses[tone])}>{icon}</div>
        )}
      </div>
      <p className={cn('mt-2 text-xl sm:text-2xl font-bold tracking-tight', toneClasses[tone])}>
        {value}
      </p>
      {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
    </div>
  );
}

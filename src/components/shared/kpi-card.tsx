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
    <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 leading-tight">
          {title}
        </p>
        {icon && (
          <div className={cn('rounded-lg p-1.5 sm:p-2 shrink-0', iconBgClasses[tone])}>
            {icon}
          </div>
        )}
      </div>
      <p
        className={cn(
          'mt-1.5 sm:mt-2 text-lg sm:text-2xl font-bold tracking-tight truncate',
          toneClasses[tone]
        )}
        title={value}
      >
        {value}
      </p>
      {subtitle && <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500 truncate">{subtitle}</p>}
    </div>
  );
}

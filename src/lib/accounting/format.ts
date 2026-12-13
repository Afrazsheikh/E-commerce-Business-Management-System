import { format } from 'date-fns';

export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatNumberIN(value: number | string | null | undefined): string {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-IN').format(num);
}

export function formatDateIN(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '—';
  try {
    const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return format(d, 'dd MMM yyyy');
  } catch {
    return String(dateStr);
  }
}

export function formatPercent(val: number | null | undefined): string {
  const num = Number(val || 0);
  return `${num.toFixed(2)}%`;
}

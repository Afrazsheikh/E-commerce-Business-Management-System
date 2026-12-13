import {
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
  subMonths,
} from 'date-fns';
import type { FullBusinessDataset } from '@/lib/data/business-data';
import type { AccountingDataset } from './engine';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'all_time'
  | 'custom';

export function resolveDatePresetRange(
  preset: DatePreset,
  customStart?: string,
  customEnd?: string
): { start: string; end: string } {
  const now = new Date();
  const fmt = (d: Date) => format(d, 'yyyy-MM-dd');

  switch (preset) {
    case 'today':
      return { start: fmt(now), end: fmt(now) };
    case 'yesterday': {
      const y = subDays(now, 1);
      return { start: fmt(y), end: fmt(y) };
    }
    case 'this_week':
      return {
        start: fmt(startOfWeek(now, { weekStartsOn: 1 })),
        end: fmt(endOfWeek(now, { weekStartsOn: 1 })),
      };
    case 'this_month':
      return { start: fmt(startOfMonth(now)), end: fmt(endOfMonth(now)) };
    case 'last_month': {
      const prev = subMonths(now, 1);
      return { start: fmt(startOfMonth(prev)), end: fmt(endOfMonth(prev)) };
    }
    case 'this_year':
      return { start: fmt(startOfYear(now)), end: fmt(endOfYear(now)) };
    case 'custom':
      return {
        start: customStart || '2000-01-01',
        end: customEnd || '2099-12-31',
      };
    case 'all_time':
    default:
      return { start: '2000-01-01', end: '2099-12-31' };
  }
}

function inRange(dateStr: string | null | undefined, start: string, end: string): boolean {
  if (!dateStr) return false;
  const d = dateStr.slice(0, 10);
  return d >= start && d <= end;
}

export function filterDatasetByRange(
  dataset: FullBusinessDataset,
  start: string,
  end: string,
  marketplaceId: string = 'all'
): AccountingDataset {
  const mpMatch = (mpId: string | null | undefined) =>
    marketplaceId === 'all' || mpId === marketplaceId;

  const orders = dataset.orders.filter(
    (o) => inRange(o.order_date, start, end) && mpMatch(o.marketplace_id)
  );
  const orderIds = new Set(orders.map((o) => o.id));
  const orderItems = dataset.orderItems.filter((oi) => orderIds.has(oi.order_id));

  const returns = dataset.returns.filter(
    (r) => inRange(r.return_date, start, end) && mpMatch(r.marketplace_id)
  );
  const returnIds = new Set(returns.map((r) => r.id));
  const returnItems = dataset.returnItems.filter((ri) => returnIds.has(ri.return_id));

  const claims = dataset.claims.filter((c) => {
    const relevantDate = c.claim_status === 'recovered' ? c.recovery_date || c.filed_date : c.filed_date || c.created_at;
    return inRange(relevantDate, start, end) && mpMatch(c.marketplace_id);
  });

  const expenses = dataset.expenses.filter(
    (e) =>
      inRange(e.expense_date, start, end) &&
      (marketplaceId === 'all' || e.marketplace_id === marketplaceId)
  );

  const settlements = dataset.settlements.filter(
    (s) => inRange(s.settlement_date, start, end) && mpMatch(s.marketplace_id)
  );

  const manualWriteOffMovements = dataset.movements.filter(
    (m) =>
      m.movement_type === 'stock_write_off' &&
      m.reference_type !== 'return' &&
      inRange(m.movement_date, start, end)
  );

  return {
    products: dataset.products,
    orders,
    orderItems,
    allOrdersLookup: dataset.orders,
    allOrderItemsLookup: dataset.orderItems,
    returns,
    returnItems,
    claims,
    expenses,
    settlements,
    manualWriteOffMovements,
  };
}

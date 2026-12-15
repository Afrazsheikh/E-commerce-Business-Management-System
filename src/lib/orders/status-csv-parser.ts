import type { OrderStatus } from '@/types/database';

export type SyncTargetStatus = 'delivered' | 'shipped' | 'cancelled' | 'rto' | 'customer_returned';

export interface ParsedStatusSyncRow {
  tempId: string;
  marketplaceOrderId: string;
  rawStatus: string;
  targetStatus: SyncTargetStatus;
  awb: string;
  courier: string;
  reverseChargeCost: number | null;
}

const ORDER_ID_KEYS = [
  'sub order no',
  'sub order id',
  'sub_order_no',
  'suborderno',
  'order item id',
  'marketplace order id',
  'marketplace_order_id',
  'amazon-order-id',
  'order no',
  'order id',
  'order_id',
];

const STATUS_KEYS = [
  'reason for credit entry',
  'order status',
  'sub order status',
  'order state',
  'order-status',
  'shipment status',
  'status',
  'delivery status',
];

const AWB_KEYS = [
  'awb',
  'awb no',
  'awb number',
  'waybill',
  'tracking number',
  'tracking id',
  'tracking no',
];

const COURIER_KEYS = ['courier', 'courier partner', 'courier name', 'carrier', 'logistics'];

const REVERSE_CHARGE_KEYS = [
  'return charge',
  'reverse charge',
  'reverse shipping',
  'rto charge',
  'return shipping fee',
];

function findColumnValue(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  // Exact normalized match first
  for (const cand of candidates) {
    for (const [k, v] of entries) {
      if (k.trim().toLowerCase().replace(/[_-]+/g, ' ') === cand.replace(/[_-]+/g, ' ')) {
        const val = String(v ?? '').trim();
        if (val) return val;
      }
    }
  }
  // Substring fallback
  for (const cand of candidates) {
    for (const [k, v] of entries) {
      if (k.trim().toLowerCase().replace(/[_-]+/g, ' ').includes(cand.replace(/[_-]+/g, ' '))) {
        const val = String(v ?? '').trim();
        if (val) return val;
      }
    }
  }
  return '';
}

export function normalizeMarketplaceStatus(raw: string): SyncTargetStatus | null {
  const s = raw.trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!s) return null;

  // Check RTO BEFORE "delivered" because "RTO Delivered" contains "delivered"!
  if (/\brto\b|return\s*to\s*origin/.test(s)) {
    return 'rto';
  }
  if (/customer\s*return|\bdto\b|\breturned\b|return\s*complete|return\s*initiated/.test(s)) {
    return 'customer_returned';
  }
  if (/cancel/.test(s)) {
    return 'cancelled';
  }
  if (/\bdelivered\b|\bdl\b/.test(s)) {
    return 'delivered';
  }
  if (/shipped|in\s*transit|dispatched|out\s*for\s*delivery|ready\s*to\s*ship/.test(s)) {
    return 'shipped';
  }
  return null;
}

export function parseOrderStatusRows(rawRows: Record<string, unknown>[]): ParsedStatusSyncRow[] {
  const results: ParsedStatusSyncRow[] = [];
  const seen = new Set<string>();

  rawRows.forEach((row, idx) => {
    const orderId = findColumnValue(row, ORDER_ID_KEYS);
    const rawStatus = findColumnValue(row, STATUS_KEYS);
    const targetStatus = normalizeMarketplaceStatus(rawStatus);

    if (!orderId || !targetStatus) return;

    const dedupeKey = orderId.toUpperCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    const awb = findColumnValue(row, AWB_KEYS);
    const courier = findColumnValue(row, COURIER_KEYS);
    const rawRev = findColumnValue(row, REVERSE_CHARGE_KEYS).replace(/[^\d.-]/g, '');
    const revNum = rawRev ? Number(rawRev) : null;

    results.push({
      tempId: `csv-${idx}-${dedupeKey}`,
      marketplaceOrderId: orderId,
      rawStatus,
      targetStatus,
      awb,
      courier,
      reverseChargeCost: revNum !== null && Number.isFinite(revNum) && revNum >= 0 ? revNum : null,
    });
  });

  return results;
}

export function isAlreadyInTargetStatus(
  currentStatus: OrderStatus,
  targetStatus: SyncTargetStatus
): boolean {
  return currentStatus === targetStatus;
}

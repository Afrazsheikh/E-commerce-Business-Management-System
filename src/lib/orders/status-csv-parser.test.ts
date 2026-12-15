import { describe, expect, it } from 'vitest';
import {
  normalizeMarketplaceStatus,
  parseOrderStatusRows,
} from './status-csv-parser';

describe('Marketplace CSV/Excel Status Sync Parser', () => {
  it('correctly distinguishes RTO Delivered from customer Delivered', () => {
    expect(normalizeMarketplaceStatus('Delivered')).toBe('delivered');
    expect(normalizeMarketplaceStatus('RTO_COMPLETE')).toBe('rto');
    expect(normalizeMarketplaceStatus('RTO Delivered')).toBe('rto');
    expect(normalizeMarketplaceStatus('Customer Return')).toBe('customer_returned');
    expect(normalizeMarketplaceStatus('Cancelled')).toBe('cancelled');
    expect(normalizeMarketplaceStatus('In Transit')).toBe('shipped');
  });

  it('parses Meesho, Flipkart, and Amazon order status export rows cleanly', () => {
    const raw = [
      {
        'Sub Order No': '363614181511172480_1',
        'Reason for Credit Entry': 'DELIVERED',
        AWB: '1490844739752863',
        Courier: 'Delhivery',
      },
      {
        'Sub Order No': '999888777666_1',
        'Reason for Credit Entry': 'RTO_COMPLETE',
        'Return Charge': '0',
      },
      {
        'Order Item ID': 'OD4321987654321000',
        'Order State': 'Return Completed',
        'Tracking ID': 'FMPP12345678',
      },
      {
        'amazon-order-id': '402-1234567-7654321',
        'order-status': 'Shipped',
      },
    ];

    const parsed = parseOrderStatusRows(raw);
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({
      marketplaceOrderId: '363614181511172480_1',
      targetStatus: 'delivered',
      awb: '1490844739752863',
      courier: 'Delhivery',
    });
    expect(parsed[1]).toMatchObject({
      marketplaceOrderId: '999888777666_1',
      targetStatus: 'rto',
      reverseChargeCost: 0,
    });
    expect(parsed[2]).toMatchObject({
      marketplaceOrderId: 'OD4321987654321000',
      targetStatus: 'customer_returned',
      awb: 'FMPP12345678',
    });
    expect(parsed[3]).toMatchObject({
      marketplaceOrderId: '402-1234567-7654321',
      targetStatus: 'shipped',
    });
  });
});

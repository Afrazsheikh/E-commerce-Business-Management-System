import { describe, expect, it } from 'vitest';
import {
  mapCourierNameToShip24Code,
  parseShip24ApiResponse,
} from './ship24';

describe('Ship24 Multi-Courier Tracking Parser', () => {
  it('maps Indian courier names to Ship24 carrier codes', () => {
    expect(mapCourierNameToShip24Code('Delhivery')).toEqual(['delhivery']);
    expect(mapCourierNameToShip24Code('Xpressbees')).toEqual(['xpressbees']);
    expect(mapCourierNameToShip24Code('Shadowfax')).toEqual(['shadowfax']);
    expect(mapCourierNameToShip24Code('Ekart Logistics')).toEqual(['ekart']);
  });

  it('extracts latest event, location, and milestone from Ship24 response', () => {
    const sample = {
      data: {
        trackings: [
          {
            tracker: { trackingNumber: '1490844739752863', shipmentReference: 'ORD-1' },
            shipment: {
              statusMilestone: 'delivered',
              originCountryCode: 'IN',
              destinationCountryCode: 'IN',
            },
            events: [
              {
                courierCode: 'delhivery',
                status: 'Shipment Picked Up',
                statusMilestone: 'info_received',
                occurrenceDatetime: '2026-12-10T10:00:00Z',
                location: 'Shimla, HP',
              },
              {
                courierCode: 'delhivery',
                status: 'Delivered to consignee',
                statusMilestone: 'delivered',
                occurrenceDatetime: '2026-12-13T16:20:00Z',
                location: 'Chandigarh',
              },
            ],
          },
        ],
      },
    };

    const parsed = parseShip24ApiResponse('1490844739752863', sample);
    expect(parsed.error).toBeUndefined();
    expect(parsed.data?.category).toBe('delivered');
    expect(parsed.data?.currentStatus).toBe('Delivered to consignee');
    expect(parsed.data?.statusLocation).toBe('Chandigarh');
    expect(parsed.data?.scans).toHaveLength(2);
  });

  it('classifies RTO scan even if milestone says delivered', () => {
    const rtoSample = {
      data: {
        trackings: [
          {
            tracker: { trackingNumber: '1490844739752863' },
            shipment: { statusMilestone: 'delivered' },
            events: [
              {
                status: 'RTO Delivered to Shipper',
                statusMilestone: 'delivered',
                occurrenceDatetime: '2026-12-14T11:00:00Z',
                location: 'Shimla Hub',
              },
            ],
          },
        ],
      },
    };

    const parsed = parseShip24ApiResponse('1490844739752863', rtoSample);
    expect(parsed.data?.category).toBe('rto');
  });
});

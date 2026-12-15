import {
  getDelhiveryTrackUrl,
  type DelhiveryScanEntry,
  type DelhiveryTrackingSummary,
} from '@/lib/tracking/delhivery';

export function mapCourierNameToShip24Code(courierName?: string): string[] | undefined {
  const c = (courierName || '').toLowerCase();
  if (!c) return undefined;
  if (c.includes('delhivery')) return ['delhivery'];
  if (c.includes('xpressbees')) return ['xpressbees'];
  if (c.includes('shadowfax')) return ['shadowfax'];
  if (c.includes('ekart')) return ['ekart'];
  if (c.includes('blue dart') || c.includes('bluedart')) return ['bluedart'];
  if (c.includes('dtdc')) return ['dtdc'];
  if (c.includes('ecom')) return ['ecom-express'];
  return undefined;
}

export interface Ship24TrackingNode {
  tracker?: {
    trackingNumber?: string;
    shipmentReference?: string | null;
    courierCode?: string[];
  };
  trackingNumber?: string;
  shipment?: {
    statusMilestone?: string;
    statusCode?: string;
    statusCategory?: string;
    deliveredBy?: string;
    originCountryCode?: string;
    destinationCountryCode?: string;
  };
  events?: Array<{
    trackingNumber?: string;
    courierCode?: string;
    status?: string;
    statusMilestone?: string;
    occurrenceDatetime?: string;
    location?: string;
  }>;
}

export function classifyShip24Category(
  milestone?: string,
  latestStatus?: string
): DelhiveryTrackingSummary['category'] {
  const m = (milestone || '').toLowerCase();
  const s = (latestStatus || '').toLowerCase();
  if (/\brto\b|return\s*to\s*origin|returned\s*to\s*shipper/.test(s)) {
    return 'rto';
  }
  if (m === 'delivered') return 'delivered';
  if (m === 'in_transit' || m === 'out_for_delivery' || m === 'available_for_pickup') {
    return 'in_transit';
  }
  if (m === 'info_received' || m === 'pending') return 'manifested';
  return 'other';
}

export function parseShip24Node(
  fallbackAwb: string,
  node: Ship24TrackingNode
): DelhiveryTrackingSummary {
  const awb = node.tracker?.trackingNumber || node.trackingNumber || fallbackAwb.trim();
  const events = Array.isArray(node.events) ? node.events : [];
  const sortedEvents = [...events].sort((a, b) =>
    (b.occurrenceDatetime || '').localeCompare(a.occurrenceDatetime || '')
  );
  const latest = sortedEvents[0];
  const milestone = node.shipment?.statusMilestone || latest?.statusMilestone || 'pending';
  const currentStatus =
    latest?.status || milestone.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const category = classifyShip24Category(milestone, latest?.status);

  const scans: DelhiveryScanEntry[] = sortedEvents.map((ev) => ({
    status: ev.status || (ev.statusMilestone || '').replace(/_/g, ' '),
    detail: ev.courierCode ? `Courier: ${ev.courierCode}` : '',
    location: ev.location || '',
    time: ev.occurrenceDatetime || '',
  }));

  return {
    awb,
    refNo: node.tracker?.shipmentReference || '',
    currentStatus,
    subStatus: milestone,
    category,
    statusDateTime: latest?.occurrenceDatetime || '',
    statusLocation: latest?.location || '',
    origin: node.shipment?.originCountryCode || '',
    destination: node.shipment?.destinationCountryCode || '',
    pickedUpDate: '',
    deliveredDate: category === 'delivered' ? latest?.occurrenceDatetime || '' : '',
    instructions: latest?.location ? `Latest hub: ${latest.location}` : '',
    trackUrl: getDelhiveryTrackUrl(awb),
    scans,
  };
}

export function parseShip24ApiResponse(
  awb: string,
  payload: unknown
): { data?: DelhiveryTrackingSummary; error?: string } {
  const json = payload as {
    errors?: Array<{ message?: string; code?: string }>;
    data?: {
      trackings?: Ship24TrackingNode[];
      tracker?: Ship24TrackingNode['tracker'];
      shipment?: Ship24TrackingNode['shipment'];
      events?: Ship24TrackingNode['events'];
    };
  } | null;

  if (!json) return { error: 'Empty response from Ship24 API.' };
  if (Array.isArray(json.errors) && json.errors.length > 0) {
    return { error: json.errors[0]?.message || 'Ship24 API error' };
  }

  const node: Ship24TrackingNode | undefined =
    json.data?.trackings?.[0] ||
    (json.data?.tracker
      ? {
          tracker: json.data.tracker,
          shipment: json.data.shipment,
          events: json.data.events,
        }
      : undefined);

  if (!node) {
    return { error: 'No tracking data returned by Ship24 for this AWB yet.' };
  }

  return { data: parseShip24Node(awb, node) };
}

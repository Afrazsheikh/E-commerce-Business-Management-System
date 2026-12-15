export interface DelhiveryScanEntry {
  status: string;
  detail: string;
  location: string;
  time: string;
}

export interface DelhiveryTrackingSummary {
  awb: string;
  refNo: string;
  currentStatus: string;
  subStatus: string;
  category: 'delivered' | 'rto' | 'in_transit' | 'manifested' | 'other';
  statusDateTime: string;
  statusLocation: string;
  origin: string;
  destination: string;
  pickedUpDate: string;
  deliveredDate: string;
  instructions: string;
  trackUrl: string;
  scans: DelhiveryScanEntry[];
}

export function getDelhiveryTrackUrl(awb: string): string {
  const clean = awb.trim();
  if (!clean) return 'https://www.delhivery.com/tracking';
  return `https://www.delhivery.com/track-v2/package/${encodeURIComponent(clean)}`;
}

export function classifyDelhiveryStatus(
  status: string,
  statusType?: string
): DelhiveryTrackingSummary['category'] {
  const s = `${status} ${statusType || ''}`.toLowerCase();
  if (/\bdelivered\b/.test(s) && !/\brto\b/.test(s) && !/undelivered|not\s*delivered/.test(s)) {
    return 'delivered';
  }
  if (/\brto\b|return\s*to\s*origin|returned/.test(s)) {
    return 'rto';
  }
  if (/in\s*transit|dispatched|reached|out\s*for\s*delivery|pending/.test(s)) {
    return 'in_transit';
  }
  if (/manifested|picked/.test(s)) {
    return 'manifested';
  }
  return 'other';
}

interface RawDelhiveryPayload {
  Error?: string;
  ShipmentData?: Array<{
    Shipment?: {
      AWB?: string;
      ReferenceNo?: string;
      RefNo?: string;
      Origin?: string;
      Destination?: string;
      PickedupDate?: string;
      DeliveredDate?: string;
      Status?: {
        Status?: string;
        StatusType?: string;
        SubStatus?: string;
        StatusDateTime?: string;
        StatusLocation?: string;
        Instructions?: string;
        Remarks?: string;
      };
      Scans?: Array<{
        ScanDetail?: {
          Scan?: string;
          Instructions?: string;
          ScannedLocation?: string;
          ScanDateTime?: string;
        };
        ShipmentScan?: {
          Status?: string;
          ScanDetail?: string;
          ScannedLocation?: string;
          ScanTime?: string;
        };
      }>;
    };
  }>;
}

export function parseDelhiveryApiResponse(
  awb: string,
  payload: unknown
): { data?: DelhiveryTrackingSummary; error?: string } {
  const raw = payload as RawDelhiveryPayload | null;
  if (!raw) {
    return { error: 'Empty response received from Delhivery API.' };
  }
  if (raw.Error) {
    if (/no such waybill|not found/i.test(raw.Error)) {
      return {
        error:
          'Delhivery API returned "No such waybill" for your account token. If this AWB was booked via Meesho/Flipkart rather than your own Delhivery One account, tap "Track on Delhivery.com" above to see live status.',
      };
    }
    return { error: raw.Error };
  }

  const shipment = raw.ShipmentData?.[0]?.Shipment;
  if (!shipment) {
    return {
      error:
        'No shipment details returned for this AWB with your API token. If this AWB was generated via Meesho/Flipkart aggregator, use the "Open on Delhivery.com" link instead.',
    };
  }

  const st = shipment.Status || {};
  const currentStatus = st.Status || 'Unknown';
  const scansRaw = Array.isArray(shipment.Scans) ? shipment.Scans : [];

  const scans: DelhiveryScanEntry[] = scansRaw
    .map((entry) => {
      const d = entry.ScanDetail;
      const s = entry.ShipmentScan;
      return {
        status: d?.Scan || s?.Status || '',
        detail: d?.Instructions || s?.ScanDetail || '',
        location: d?.ScannedLocation || s?.ScannedLocation || '',
        time: d?.ScanDateTime || s?.ScanTime || '',
      };
    })
    .filter((x) => x.status || x.detail || x.location)
    .reverse();

  return {
    data: {
      awb: shipment.AWB || awb.trim(),
      refNo: shipment.ReferenceNo || shipment.RefNo || '',
      currentStatus,
      subStatus: st.SubStatus || '',
      category: classifyDelhiveryStatus(currentStatus, st.StatusType),
      statusDateTime: st.StatusDateTime || '',
      statusLocation: st.StatusLocation || '',
      origin: shipment.Origin || '',
      destination: shipment.Destination || '',
      pickedUpDate: shipment.PickedupDate || '',
      deliveredDate: shipment.DeliveredDate || '',
      instructions: st.Instructions || st.Remarks || '',
      trackUrl: getDelhiveryTrackUrl(shipment.AWB || awb),
      scans,
    },
  };
}

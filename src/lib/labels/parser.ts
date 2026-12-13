import { INDIAN_STATES } from '@/lib/accounting/constants';

export interface ParsedLabelOrder {
  tempId: string;
  pageNumber: number;
  marketplaceOrderId: string;
  skuRaw: string;
  quantity: number;
  sellingPrice: number | null;
  orderDate: string | null;
  customerName: string;
  shippingState: string;
  shippingStateCode: string;
  shippingPincode: string;
  courier: string;
  awb: string;
  paymentMode: 'COD' | 'PREPAID' | 'UNKNOWN';
  rawSnippet: string;
}

const KNOWN_COURIERS = [
  'Valmo',
  'Delhivery',
  'Xpressbees',
  'Shadowfax',
  'Ecom Express',
  'Pocketship',
  'Ekart',
  'Blue Dart',
  'Amazon Transportation',
  'DTDC',
];

function normalizeDateToISO(raw: string): string | null {
  const clean = raw.trim();
  // YYYY-MM-DD
  let m = clean.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  // DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY
  m = clean.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

function detectState(text: string): { name: string; code: string } {
  const lower = text.toLowerCase();
  for (const st of INDIAN_STATES) {
    // Word-boundary-safe check for state names
    const escaped = st.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return { name: st.name, code: st.code };
    }
  }
  // Common alternate spellings
  if (/\bnew delhi\b/i.test(lower)) return { name: 'Delhi', code: '07' };
  if (/\btelengana\b/i.test(lower)) return { name: 'Telangana', code: '36' };
  return { name: '', code: '' };
}

function detectPincode(text: string): string {
  // Look near address / state / pincode first
  const pinHint = text.match(/(?:pin(?:code)?\s*[:-]?\s*|-\s*)([1-9]\d{5})\b/i);
  if (pinHint) return pinHint[1];
  const allPins = text.match(/\b([1-9]\d{5})\b/g);
  return allPins && allPins.length > 0 ? allPins[0] : '';
}

function detectOrderId(text: string, marketplaceSlug: string): string {
  // 1. Meesho Sub Order No / Order No (e.g. 123456789012_1 or 123456789012345)
  const subOrderMatch = text.match(
    /(?:sub\s*order\s*(?:no|id|#)?\s*[:#-]?\s*)([A-Z0-9_-]{6,32})/i
  );
  if (subOrderMatch) return subOrderMatch[1].trim();

  // 2. Flipkart OD... ID
  if (marketplaceSlug === 'flipkart' || /\bOD\d{10,22}\b/i.test(text)) {
    const fk = text.match(/\b(OD\d{10,22})\b/i);
    if (fk) return fk[1].toUpperCase();
  }

  // 3. Amazon 123-1234567-1234567
  const amz = text.match(/\b(\d{3}-\d{7}-\d{7})\b/);
  if (amz) return amz[1];

  // 4. Generic Order No / Order ID
  const genericOrder = text.match(
    /(?:order\s*(?:no|id|number|#)?\s*[:#-]?\s*)([A-Z0-9_-]{6,32})/i
  );
  if (genericOrder) return genericOrder[1].trim();

  // 5. Fallback to trailing table token like 123456789012_1
  const underscoreId = text.match(/\b(\d{8,18}_\d{1,3})\b/);
  if (underscoreId) return underscoreId[1];

  return '';
}

function detectSkuAndQty(
  text: string,
  knownSkus: string[]
): { skuRaw: string; quantity: number } {
  // 1. Try direct match against seller's existing SKUs (most reliable!)
  const upperText = text.toUpperCase();
  for (const sku of knownSkus) {
    const cleanSku = sku.trim().toUpperCase();
    if (!cleanSku) continue;
    const escaped = cleanSku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`, 'i').test(upperText)) {
      // Look for Qty near the matched SKU or anywhere in label
      const qtyNear = text.match(
        new RegExp(`${escaped}[\\s\\S]{0,60}?\\b(?:qty\\s*[:#-]?\\s*)?(\\d{1,3})\\b`, 'i')
      );
      const explicitQty = text.match(/\bqty\s*[:#-]?\s*(\d{1,3})\b/i);
      const qty = explicitQty
        ? Number(explicitQty[1])
        : qtyNear && Number(qtyNear[1]) > 0 && Number(qtyNear[1]) <= 50
          ? Number(qtyNear[1])
          : 1;
      return { skuRaw: cleanSku, quantity: Math.max(1, qty) };
    }
  }

  // 2. Look for Meesho Product Details table row: "SKU Size Qty Color Order No."
  const tableMatch = text.match(
    /SKU\s+Size\s+Qty[\s\S]{0,120}?\n\s*([A-Z0-9._/-]{2,40})\s+[A-Za-z0-9-]{1,15}\s+(\d{1,3})\b/i
  );
  if (tableMatch) {
    return {
      skuRaw: tableMatch[1].trim().toUpperCase(),
      quantity: Math.max(1, Number(tableMatch[2]) || 1),
    };
  }

  // 3. Look for explicit "SKU: XYZ"
  const skuMatch = text.match(/\bSKU\s*(?:ID|Code)?\s*[:#-]\s*([A-Z0-9._/-]{2,40})/i);
  const qtyMatch = text.match(/\b(?:Qty|Quantity)\s*[:#-]?\s*(\d{1,3})\b/i);

  return {
    skuRaw: skuMatch ? skuMatch[1].trim().toUpperCase() : '',
    quantity: qtyMatch ? Math.max(1, Number(qtyMatch[1]) || 1) : 1,
  };
}

function detectPrice(text: string): number | null {
  // Look for Total / Invoice Value / COD Amount / Rs. / ₹
  const patterns = [
    /(?:total|invoice\s*(?:value|amount)|grand\s*total|cod\s*amount)\s*[:#-]?\s*(?:rs\.?|inr|₹)?\s*([0-9]+(?:\.[0-9]{1,2})?)/i,
    /(?:₹|rs\.?)\s*([0-9]+(?:\.[0-9]{1,2})?)/i,
  ];
  for (const pat of patterns) {
    const m = text.match(pat);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0 && n < 500000) return n;
    }
  }
  return null;
}

function detectCustomerName(text: string): string {
  const m = text.match(/(?:Customer\s*Address|Ship\s*To|Deliver\s*To)\s*[:#-]?\s*\n?\s*([A-Za-z][A-Za-z\s.]{1,45})/i);
  if (m) {
    const line = m[1].split('\n')[0].trim();
    if (!/return\s*address|order|sku/i.test(line)) return line;
  }
  return '';
}

function detectCourierAndAwb(text: string): { courier: string; awb: string } {
  let courier = '';
  for (const c of KNOWN_COURIERS) {
    if (new RegExp(c, 'i').test(text)) {
      courier = c;
      break;
    }
  }
  const awbMatch = text.match(/\b(?:AWB|Waybill|Tracking\s*(?:ID|No))\s*[:#-]?\s*([A-Z0-9]{8,24})/i);
  return {
    courier,
    awb: awbMatch ? awbMatch[1].trim() : '',
  };
}

/**
 * Splits a single PDF page that may contain multiple shipping labels (e.g., Meesho 4-in-1 A4 sheet)
 * into individual label text chunks.
 */
export function splitPageIntoLabelBlocks(pageText: string): string[] {
  const clean = pageText.replace(/\r/g, '').trim();
  if (!clean) return [];

  // If "Customer Address" appears 2+ times on one page, split cleanly by Customer Address
  const customerMatches = clean.match(/Customer\s*Address/gi);
  if (customerMatches && customerMatches.length > 1) {
    const parts = clean.split(/(?=Customer\s*Address)/gi).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) return parts;
  }

  return [clean];
}

export function parseLabelPages(
  pages: string[],
  options: {
    marketplaceSlug?: string;
    knownSkus?: string[];
  } = {}
): ParsedLabelOrder[] {
  const marketplaceSlug = (options.marketplaceSlug || 'meesho').toLowerCase();
  const knownSkus = options.knownSkus || [];
  const results: ParsedLabelOrder[] = [];
  const seenInPdf = new Set<string>();

  pages.forEach((rawPage, idx) => {
    const pageNumber = idx + 1;
    const blocks = splitPageIntoLabelBlocks(rawPage);

    for (const block of blocks) {
      const orderId = detectOrderId(block, marketplaceSlug);
      if (!orderId) continue;

      // Prevent duplicate rows within the same multi-page PDF (e.g., label + separate invoice page for same order)
      const dedupeKey = orderId.toUpperCase();
      if (seenInPdf.has(dedupeKey)) {
        // Enrich existing entry with price/date if the second page was the tax invoice page!
        const existing = results.find((r) => r.marketplaceOrderId.toUpperCase() === dedupeKey);
        if (existing) {
          if (existing.sellingPrice === null) existing.sellingPrice = detectPrice(block);
          if (!existing.orderDate) {
            const dMatch = block.match(/(?:Order|Invoice)\s*Date\s*[:#-]?\s*([0-9./-]{8,12})/i);
            if (dMatch) existing.orderDate = normalizeDateToISO(dMatch[1]);
          }
        }
        continue;
      }
      seenInPdf.add(dedupeKey);

      const { skuRaw, quantity } = detectSkuAndQty(block, knownSkus);
      const state = detectState(block);
      const pincode = detectPincode(block);
      const { courier, awb } = detectCourierAndAwb(block);
      const dateMatch = block.match(/(?:Order|Invoice)\s*Date\s*[:#-]?\s*([0-9./-]{8,12})/i);
      const orderDate = dateMatch ? normalizeDateToISO(dateMatch[1]) : null;
      const paymentMode = /\bCOD\b|Cash\s*on\s*Delivery/i.test(block)
        ? 'COD'
        : /\bPrepaid\b/i.test(block)
          ? 'PREPAID'
          : 'UNKNOWN';

      results.push({
        tempId: `${pageNumber}-${dedupeKey}`,
        pageNumber,
        marketplaceOrderId: orderId,
        skuRaw,
        quantity,
        sellingPrice: detectPrice(block),
        orderDate,
        customerName: detectCustomerName(block),
        shippingState: state.name,
        shippingStateCode: state.code,
        shippingPincode: pincode,
        courier,
        awb,
        paymentMode,
        rawSnippet: block.slice(0, 180).replace(/\s+/g, ' '),
      });
    }
  });

  return results;
}

import { INDIAN_STATES } from '@/lib/accounting/constants';

export interface ParsedLabelOrder {
  tempId: string;
  pageNumber: number;
  marketplaceOrderId: string;
  skuRaw: string;
  productName: string;
  hsnCode: string;
  gstRate: number | null;
  size: string;
  color: string;
  quantity: number;
  grossAmount: number | null;
  discount: number;
  sellingPrice: number | null; // Net payable / total
  orderDate: string | null;
  invoiceNumber: string;
  customerName: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingStateCode: string;
  shippingPincode: string;
  courier: string;
  awb: string;
  paymentMode: 'COD' | 'PREPAID' | 'UNKNOWN';
  sourceFileName?: string;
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
  let m = clean.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  m = clean.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

function matchStateName(text: string): { name: string; code: string } {
  const lower = text.toLowerCase();
  for (const st of INDIAN_STATES) {
    const escaped = st.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return { name: st.name, code: st.code };
    }
  }
  if (/\bnew delhi\b/i.test(lower)) return { name: 'Delhi', code: '07' };
  if (/\btelengana\b/i.test(lower)) return { name: 'Telangana', code: '36' };
  return { name: '', code: '' };
}

/**
 * Extracts customer shipping section ONLY (excluding "If undelivered, return to:" and "Sold by:")
 * so seller return address state/pincode never overrides buyer location.
 */
function extractBuyerSection(block: string): string {
  // Prefer Customer Address block up to "If undelivered" / "Prepaid" / "COD" / "Product Details"
  const custMatch = block.match(
    /(?:Customer\s*Address|Ship\s*To|Deliver\s*To)([\s\S]{10,450}?)(?:If\s*undelivered|Return\s*Address|Prepaid|Cash\s*on\s*Delivery|Product\s*Details|Delhivery|Valmo|Xpressbees|Shadowfax|Ecom\s*Express|Ekart|$)/i
  );
  if (custMatch) return custMatch[1].trim();

  // Fallback to BILL TO / SHIP TO section up to Sold by
  const billMatch = block.match(
    /BILL\s*TO\s*\/\s*SHIP\s*TO([\s\S]{10,450}?)(?:Sold\s*by|Purchase\s*Order|$)/i
  );
  if (billMatch) return billMatch[1].trim();

  return block;
}

function extractLocationDetails(block: string): {
  customerName: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingStateCode: string;
  shippingPincode: string;
} {
  const buyerSection = extractBuyerSection(block);
  const lines = buyerSection
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^(Customer\s*Address|BILL\s*TO|SHIP\s*TO|Deliver\s*To)[:\s-]*$/i.test(l));

  const customerName =
    lines[0] && !/\d{6}/.test(lines[0]) && !/return\s*address|order|sku/i.test(lines[0])
      ? lines[0].replace(/^[-:\s]+/, '').slice(0, 60)
      : '';

  const addressLines = customerName ? lines.slice(1) : lines;
  const shippingAddress = addressLines.join(', ').slice(0, 240);

  // Place of Supply hint from Tax Invoice is very accurate for state
  const posMatch = block.match(/Place\s*of\s*Supply\s*[:#-]?\s*([A-Za-z\s]+)/i);
  let state = posMatch ? matchStateName(posMatch[1]) : { name: '', code: '' };
  if (!state.name) {
    state = matchStateName(buyerSection);
  }
  if (!state.name) {
    // Last-resort fallback excluding return/sold-by block
    const stripped = block
      .replace(/If\s*undelivered[\s\S]{0,250}?\d{6}/i, '')
      .replace(/Sold\s*by[\s\S]{0,250}?\d{6}/i, '');
    state = matchStateName(stripped);
  }

  const pinMatch = buyerSection.match(/\b([1-9]\d{5})\b/);
  const shippingPincode = pinMatch ? pinMatch[1] : '';

  // Extract city from the last address line before pincode (e.g. "Chandigarh, Chandigarh, 160101")
  let shippingCity = '';
  const lastAddrLine = addressLines[addressLines.length - 1] || '';
  const cityMatch = lastAddrLine.match(/^([A-Za-z\s]+?)(?:,|\s+-|\s+\d{6}|$)/);
  if (cityMatch) {
    shippingCity = cityMatch[1].trim();
  }
  if (!shippingCity && state.name) {
    shippingCity = state.name;
  }

  return {
    customerName,
    shippingAddress,
    shippingCity,
    shippingState: state.name,
    shippingStateCode: state.code,
    shippingPincode,
  };
}

function detectOrderId(text: string, marketplaceSlug: string): string {
  // 1. Sub Order No / Order No (handles both inline and next-line, e.g. Meesho Product Details table)
  const subOrderMatch = text.match(
    /(?:sub\s*order\s*(?:no|id|#)?\s*[:#-]?\s*)([A-Z0-9_-]{6,32})/i
  );
  if (subOrderMatch) return subOrderMatch[1].trim();

  // 2. Underscore Order ID like 363614181511172480_1 (standard Meesho format)
  const meeshoOrderNo = text.match(/\b(\d{10,22}_\d{1,3})\b/);
  if (meeshoOrderNo) return meeshoOrderNo[1];

  // 3. Flipkart OD... ID
  if (marketplaceSlug === 'flipkart' || /\bOD\d{10,22}\b/i.test(text)) {
    const fk = text.match(/\b(OD\d{10,22})\b/i);
    if (fk) return fk[1].toUpperCase();
  }

  // 4. Amazon 123-1234567-1234567
  const amz = text.match(/\b(\d{3}-\d{7}-\d{7})\b/);
  if (amz) return amz[1];

  // 5. Purchase Order No. / Order ID
  const poMatch = text.match(
    /(?:Purchase\s*Order\s*No\.?|Order\s*(?:No\.?|ID|Number|#))\s*[:#-]?\s*\n?\s*([A-Z0-9_-]{6,32})/i
  );
  if (poMatch && !/^Date$/i.test(poMatch[1])) return poMatch[1].trim();

  return '';
}

function detectProductTableRow(
  text: string,
  knownSkus: string[]
): { skuRaw: string; size: string; color: string; quantity: number } {
  // 1. Check Meesho "Product Details" row:
  // Header: "SKU Size Qty Color Order No."
  // Row:    "ksbz8-BSjOz2DrBQ3s Free Size 1 Metallic 363614181511172480_1"
  const pdMatch = text.match(
    /SKU\s+Size\s+Qty\s+Color\s+Order\s*No\.?[\s\S]{0,80}?\n\s*([^\s]+)\s+(.+?)\s+(\d{1,3})\s+([A-Za-z0-9/-]+)\s+\d{8,22}(?:_\d+)?/i
  );
  if (pdMatch) {
    return {
      skuRaw: pdMatch[1].trim(),
      size: pdMatch[2].trim(),
      quantity: Math.max(1, Number(pdMatch[3]) || 1),
      color: pdMatch[4].trim(),
    };
  }

  // 2. Try matching against seller's existing SKUs (case-insensitive)
  const upperText = text.toUpperCase();
  for (const sku of knownSkus) {
    const cleanSku = sku.trim();
    if (!cleanSku) continue;
    const escaped = cleanSku.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`, 'i').test(upperText)) {
      const explicitQty = text.match(/\bqty\s*[:#-]?\s*(\d{1,3})\b/i);
      return {
        skuRaw: cleanSku,
        size: '',
        color: '',
        quantity: explicitQty ? Math.max(1, Number(explicitQty[1]) || 1) : 1,
      };
    }
  }

  // 3. Explicit "SKU: XYZ"
  const skuMatch = text.match(/\bSKU\s*(?:ID|Code)?\s*[:#-]\s*([A-Z0-9._/-]{2,40})/i);
  const qtyMatch = text.match(/\b(?:Qty|Quantity)\s*[:#-]?\s*(\d{1,3})\b/i);

  return {
    skuRaw: skuMatch ? skuMatch[1].trim() : '',
    size: '',
    color: '',
    quantity: qtyMatch ? Math.max(1, Number(qtyMatch[1]) || 1) : 1,
  };
}

function detectInvoiceDetails(text: string): {
  productName: string;
  hsnCode: string;
  gstRate: number | null;
  grossAmount: number | null;
  discount: number;
  sellingPrice: number | null;
  invoiceNumber: string;
  orderDate: string | null;
} {
  let productName = '';
  let hsnCode = '';
  let gstRate: number | null = null;
  let grossAmount: number | null = null;
  let discount = 0;
  let sellingPrice: number | null = null;

  // Match Tax Invoice line item: Description ... HSN Qty Rs.Gross Rs.Discount Rs.Taxable ... Rs.Total
  const itemLineMatch = text.match(
    /Description\s+HSN\s+Qty[\s\S]{0,80}?\n([\s\S]{5,350}?)\b(\d{4,8})\s+\d{1,3}\s+Rs\.?\s*([0-9]+(?:\.[0-9]{1,2})?)\s+Rs\.?\s*([0-9]+(?:\.[0-9]{1,2})?)\s+Rs\.?\s*([0-9]+(?:\.[0-9]{1,2})?)[\s\S]{0,120}?Rs\.?\s*([0-9]+(?:\.[0-9]{1,2})?)/i
  );

  if (itemLineMatch) {
    productName = itemLineMatch[1].replace(/\s+/g, ' ').trim();
    hsnCode = itemLineMatch[2].trim();
    grossAmount = Number(itemLineMatch[3]);
    discount = Number(itemLineMatch[4]);
    // Last captured Rs. in the item block (either tax or total; check Total separately below too)
  }

  // Fallback HSN if printed near Description
  if (!hsnCode) {
    const hsnMatch = text.match(/\bHSN\b[\s\S]{0,60}?\b(\d{4,8})\b/i);
    if (hsnMatch && hsnMatch[1].length >= 4) hsnCode = hsnMatch[1];
  }

  // GST Rate (e.g. IGST @18.0% or CGST @9.0%)
  const gstMatch = text.match(/(?:IGST|GST|CGST|SGST)\s*@?\s*(\d{1,2}(?:\.\d{1,2})?)\s*%/i);
  if (gstMatch) {
    const parsedRate = Number(gstMatch[1]);
    if (/CGST|SGST/i.test(gstMatch[0]) && parsedRate < 15) {
      gstRate = parsedRate * 2;
    } else {
      gstRate = parsedRate;
    }
  }

  // Final Invoice Total (e.g. "Total Rs.59.95 Rs.393.03" -> last Rs. amount on Total row!)
  const totalLines = text.match(/Total[^\n]*Rs\.?\s*[0-9]+(?:\.[0-9]{1,2})?/gi);
  if (totalLines && totalLines.length > 0) {
    const lastLine = totalLines[totalLines.length - 1];
    const amounts = lastLine.match(/Rs\.?\s*([0-9]+(?:\.[0-9]{1,2})?)/gi);
    if (amounts && amounts.length > 0) {
      const lastAmt = amounts[amounts.length - 1].replace(/Rs\.?\s*/i, '');
      const val = Number(lastAmt);
      if (Number.isFinite(val) && val > 0) sellingPrice = val;
    }
  }

  if (sellingPrice === null) {
    const fallbackPrice = text.match(/(?:₹|Rs\.?)\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
    if (fallbackPrice) {
      const val = Number(fallbackPrice[1]);
      if (Number.isFinite(val) && val > 0 && val < 500000) sellingPrice = val;
    }
  }

  const invMatch = text.match(/Invoice\s*No\.?\s*[:#-]?\s*\n?\s*([A-Z0-9_-]{4,30})/i);
  const invoiceNumber = invMatch && !/^Date$/i.test(invMatch[1]) ? invMatch[1].trim() : '';

  const dateMatch = text.match(
    /(?:Order\s*Date|Invoice\s*Date)\s*[:#-]?\s*\n?\s*([0-9./-]{8,12})/i
  );
  const orderDate = dateMatch ? normalizeDateToISO(dateMatch[1]) : null;

  return {
    productName,
    hsnCode,
    gstRate,
    grossAmount,
    discount,
    sellingPrice,
    invoiceNumber,
    orderDate,
  };
}

function detectCourierAndAwb(text: string): { courier: string; awb: string } {
  let courier = '';
  for (const c of KNOWN_COURIERS) {
    if (new RegExp(c, 'i').test(text)) {
      courier = c;
      break;
    }
  }
  const explicitAwb = text.match(
    /\b(?:AWB|Waybill|Tracking\s*(?:ID|No))\s*[:#-]?\s*([A-Z0-9]{8,24})/i
  );
  if (explicitAwb) {
    return { courier, awb: explicitAwb[1].trim() };
  }
  // Standalone 12-18 digit barcode number on its own line (e.g. 1490844739752863 on Delhivery Meesho label)
  const standaloneBarcode = text.match(/\n\s*(\d{12,18})\s*\n/);
  return {
    courier,
    awb: standaloneBarcode ? standaloneBarcode[1].trim() : '',
  };
}

export function splitPageIntoLabelBlocks(pageText: string): string[] {
  const clean = pageText.replace(/\r/g, '').trim();
  if (!clean) return [];

  // 1. Multiple Meesho "Customer Address" blocks on one page (e.g. 2-in-1 / 4-in-1 labels)
  const customerMatches = clean.match(/Customer\s*Address/gi);
  if (customerMatches && customerMatches.length > 1) {
    const parts = clean
      .split(/(?=Customer\s*Address)/gi)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) return parts;
  }

  // 2. Multiple standalone "Ship To" / "Deliver To" blocks (Flipkart / Amazon; ignores "BILL TO / SHIP TO")
  const shipMatches = clean.match(/(?:^|\n)\s*(?:Ship\s*To|Deliver\s*To)\b/gi);
  if (shipMatches && shipMatches.length > 1) {
    const parts = clean
      .split(/(?=(?:^|\n)\s*(?:Ship\s*To|Deliver\s*To)\b)/gi)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) return parts;
  }

  // 3. Multiple standalone "TAX INVOICE" sections on the same page
  const invoiceMatches = clean.match(/(?:^|\n)\s*TAX\s+INVOICE\b/gi);
  if (invoiceMatches && invoiceMatches.length > 1) {
    const parts = clean
      .split(/(?=(?:^|\n)\s*TAX\s+INVOICE\b)/gi)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) return parts;
  }

  // 4. Compact multi-order page with multiple "Sub Order No" headers
  const subOrderMatches = clean.match(/(?:^|\n)\s*Sub\s*Order\s*(?:No|ID|#)\b/gi);
  if (subOrderMatches && subOrderMatches.length > 1) {
    const parts = clean
      .split(/(?=(?:^|\n)\s*Sub\s*Order\s*(?:No|ID|#)\b)/gi)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) return parts;
  }

  return [clean];
}

export function detectMarketplaceFromPages(
  pages: string[]
): 'meesho' | 'flipkart' | 'amazon' | null {
  const sample = pages.slice(0, 5).join('\n');
  if (!sample.trim()) return null;
  if (/\b\d{3}-\d{7}-\d{7}\b/.test(sample) || /Amazon\s*Transportation/i.test(sample)) {
    return 'amazon';
  }
  if (/\bOD\d{10,22}\b/i.test(sample) || /\bEkart\b/i.test(sample)) {
    return 'flipkart';
  }
  if (/\b\d{10,22}_\d{1,3}\b/.test(sample) || /\bValmo\b|\bMeesho\b/i.test(sample)) {
    return 'meesho';
  }
  return null;
}

export function parseLabelPages(
  pages: string[],
  options: {
    marketplaceSlug?: string;
    knownSkus?: string[];
    sourceFileName?: string;
  } = {}
): ParsedLabelOrder[] {
  const marketplaceSlug = (options.marketplaceSlug || 'meesho').toLowerCase();
  const knownSkus = options.knownSkus || [];
  const sourceFileName = options.sourceFileName || '';
  const results: ParsedLabelOrder[] = [];
  const seenInPdf = new Set<string>();

  function mergeInvoiceIntoOrder(existing: ParsedLabelOrder, block: string) {
    const inv = detectInvoiceDetails(block);
    if (existing.sellingPrice === null && inv.sellingPrice !== null) {
      existing.sellingPrice = inv.sellingPrice;
    }
    if (existing.grossAmount === null && inv.grossAmount !== null) {
      existing.grossAmount = inv.grossAmount;
    }
    if (existing.discount === 0 && inv.discount > 0) {
      existing.discount = inv.discount;
    }
    if ((!existing.productName || existing.productName === existing.skuRaw) && inv.productName) {
      existing.productName = inv.productName;
    }
    if (!existing.hsnCode && inv.hsnCode) existing.hsnCode = inv.hsnCode;
    if (existing.gstRate === null && inv.gstRate !== null) existing.gstRate = inv.gstRate;
    if (!existing.orderDate && inv.orderDate) existing.orderDate = inv.orderDate;
    if (!existing.invoiceNumber && inv.invoiceNumber) existing.invoiceNumber = inv.invoiceNumber;
  }

  pages.forEach((rawPage, idx) => {
    const pageNumber = idx + 1;
    const blocks = splitPageIntoLabelBlocks(rawPage);

    for (const block of blocks) {
      const orderId = detectOrderId(block, marketplaceSlug);
      if (!orderId) continue;

      const dedupeKey = orderId.toUpperCase();
      if (seenInPdf.has(dedupeKey)) {
        const existing = results.find((r) => r.marketplaceOrderId.toUpperCase() === dedupeKey);
        if (existing) mergeInvoiceIntoOrder(existing, block);
        continue;
      }

      // Check if this block is a standalone TAX INVOICE page matching an earlier sub-order (e.g. PO "12345" for SubOrder "12345_1")
      const isInvoiceContinuation =
        /\bTAX\s+INVOICE\b/i.test(block) &&
        !/\bCustomer\s*Address\b/i.test(block) &&
        !/\bSKU\s+Size\s+Qty\b/i.test(block);
      if (isInvoiceContinuation) {
        const matchingSubOrder = results.find((r) => {
          const idUp = r.marketplaceOrderId.toUpperCase();
          return idUp === dedupeKey || idUp.startsWith(`${dedupeKey}_`);
        });
        if (matchingSubOrder) {
          mergeInvoiceIntoOrder(matchingSubOrder, block);
          continue;
        }
      }

      seenInPdf.add(dedupeKey);

      const { skuRaw, size, color, quantity } = detectProductTableRow(block, knownSkus);
      const loc = extractLocationDetails(block);
      const { courier, awb } = detectCourierAndAwb(block);
      const inv = detectInvoiceDetails(block);

      const paymentMode = /\bCOD\b|Cash\s*on\s*Delivery/i.test(block)
        ? 'COD'
        : /\bPrepaid\b/i.test(block)
          ? 'PREPAID'
          : 'UNKNOWN';

      results.push({
        tempId: `${sourceFileName || 'pdf'}-${pageNumber}-${dedupeKey}`,
        pageNumber,
        marketplaceOrderId: orderId,
        skuRaw,
        productName: inv.productName || skuRaw,
        hsnCode: inv.hsnCode,
        gstRate: inv.gstRate,
        size,
        color,
        quantity,
        grossAmount: inv.grossAmount,
        discount: inv.discount,
        sellingPrice: inv.sellingPrice,
        orderDate: inv.orderDate,
        invoiceNumber: inv.invoiceNumber,
        customerName: loc.customerName,
        shippingAddress: loc.shippingAddress,
        shippingCity: loc.shippingCity,
        shippingState: loc.shippingState,
        shippingStateCode: loc.shippingStateCode,
        shippingPincode: loc.shippingPincode,
        courier,
        awb,
        paymentMode,
        sourceFileName,
        rawSnippet: block.slice(0, 180).replace(/\s+/g, ' '),
      });
    }
  });

  return results;
}

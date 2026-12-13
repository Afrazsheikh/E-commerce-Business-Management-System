import { describe, expect, it } from 'vitest';
import { detectMarketplaceFromPages, parseLabelPages } from './parser';

describe('Daily Shipping Label PDF Text Parser', () => {
  it('parses the real Meesho Label + Tax Invoice OCR accurately (Chandigarh vs Seller Shimla)', () => {
    const realMeeshoPage = `
Customer Address
Afraz
infosys gate -1
Rajiv Gandhi Chandigarh Technology Park,
Kishangarh, Chandigarh, Chandigarh District,
Chandigarh
gate 1
Chandigarh, Chandigarh, 160101
If undelivered, return to:
AgriMoto
Silana 2 113, Silana, Silana 2 113
-
Shimla, Himachal Pradesh, 171202
Prepaid: Do not collect cash
Delhivery
Pickup
Destination Code
Chandigarh_Raiprvl
g_L
(Chandigarh)
Return Code
171202,4128996
1490844739752863
Product Details
SKU Size Qty Color Order No.
ksbz8-BSjOz2DrBQ3s Free Size 1 Metallic 363614181511172480_1
TAX INVOICE Original For Recipient
BILL TO / SHIP TO
Afraz - infosys gate -1, Rajiv Gandhi Chandigarh
Technology Park, Kishangarh, Chandigarh, Chandigarh
District, Chandigarh , gate 1, Chandigarh, Chandigarh,
160101, Place of Supply: chandigarh
Sold by : Mohammad abdul rehmaan
AgriMoto, Silana 2 113 Silana, Shimla, Himachal Pradesh, 171202
GSTIN - 02GDCPR0553J1ZN
Purchase Order No.
363614181511172480
Invoice No.
ksbz8271310
Order Date
13.12.2026
Invoice Date
13.12.2026
Description HSN Qty Gross Amount Discount Taxable Value Taxes Total
Gear Head 26 mm 9 Teeth
for Brush Cutter GX35 / 139F
/ 4 Stroke & 2 Stroke
Compatible - Free Size
843290 1 Rs.423.03 Rs.30.00 Rs.333.08 IGST @18.0% Rs.59.95 Rs.393.03
Other Charges 843290 NA Rs.0.00 Rs.0 Rs.0.00 IGST @18.0% Rs.0.00 Rs.0.00
Total Rs.59.95 Rs.393.03
    `;

    const parsed = parseLabelPages([realMeeshoPage], {
      marketplaceSlug: 'meesho',
      knownSkus: [],
    });

    expect(parsed).toHaveLength(1);
    const o = parsed[0];
    expect(o.marketplaceOrderId).toBe('363614181511172480_1');
    expect(o.skuRaw).toBe('ksbz8-BSjOz2DrBQ3s');
    expect(o.size).toBe('Free Size');
    expect(o.color).toBe('Metallic');
    expect(o.quantity).toBe(1);
    expect(o.productName).toContain('Gear Head 26 mm 9 Teeth');
    expect(o.hsnCode).toBe('843290');
    expect(o.gstRate).toBe(18);
    expect(o.grossAmount).toBe(423.03);
    expect(o.discount).toBe(30);
    expect(o.sellingPrice).toBe(393.03);
    expect(o.invoiceNumber).toBe('ksbz8271310');
    expect(o.orderDate).toBe('2026-12-13');
    expect(o.customerName).toBe('Afraz');
    expect(o.shippingState).toBe('Chandigarh');
    expect(o.shippingStateCode).toBe('04');
    expect(o.shippingPincode).toBe('160101');
    expect(o.courier).toBe('Delhivery');
    expect(o.awb).toBe('1490844739752863');
    expect(o.paymentMode).toBe('PREPAID');
  });

  it('splits 4-in-1 multi-label page and merges invoice page for same order', () => {
    const multiLabelPage = `
      Customer Address
      Amit Patel
      Surat, Gujarat - 395007
      Prepaid
      Delhivery
      Sub Order No: 111222333444_1
      SKU: KURTA-BLU-M
      Qty: 1

      Customer Address
      Neha Gupta
      Jaipur, Rajasthan - 302001
      COD
      Xpressbees
      Sub Order No: 999888777666_1
      SKU: KURTA-BLU-L
      Qty: 3
    `;

    const invoiceContinuationPage = `
      TAX INVOICE
      Sub Order No: 111222333444_1
      Invoice Date: 12.12.2026
      Total Rs. 599.00
    `;

    const parsed = parseLabelPages([multiLabelPage, invoiceContinuationPage], {
      marketplaceSlug: 'meesho',
      knownSkus: ['KURTA-BLU-M', 'KURTA-BLU-L'],
    });

    expect(parsed).toHaveLength(2);
    expect(parsed[0].marketplaceOrderId).toBe('111222333444_1');
    expect(parsed[0].shippingState).toBe('Gujarat');
    expect(parsed[0].sellingPrice).toBe(599);
    expect(parsed[0].orderDate).toBe('2026-12-12');

    expect(parsed[1].marketplaceOrderId).toBe('999888777666_1');
    expect(parsed[1].quantity).toBe(3);
    expect(parsed[1].shippingState).toBe('Rajasthan');
  });

  it('supports Flipkart OD order IDs and Amazon 3-part order IDs', () => {
    const fkPage = `
      Ship To
      Rahul Nair
      Bengaluru, Karnataka - 560001
      Ekart
      OD4321987654321000
      SKU: BOTTLE-SLV-1L Qty: 1
    `;
    const amzPage = `
      Ship To
      Karan Singh
      New Delhi - 110001
      Order ID: 402-1234567-7654321
      SKU: CASE-NVY-01 Qty: 2
    `;

    const fkParsed = parseLabelPages([fkPage], {
      marketplaceSlug: 'flipkart',
      knownSkus: ['BOTTLE-SLV-1L'],
    });
    const amzParsed = parseLabelPages([amzPage], {
      marketplaceSlug: 'amazon',
      knownSkus: ['CASE-NVY-01'],
    });

    expect(fkParsed[0].marketplaceOrderId).toBe('OD4321987654321000');
    expect(fkParsed[0].skuRaw).toBe('BOTTLE-SLV-1L');
    expect(amzParsed[0].marketplaceOrderId).toBe('402-1234567-7654321');
    expect(amzParsed[0].shippingState).toBe('Delhi');
  });

  it('extracts every single order from a bulk multi-page PDF including 2-up Flipkart labels and separate Tax Invoice pages', () => {
    const bulkPages = [
      // Page 1: Meesho shipping label ONLY (invoice on page 2)
      `
        Customer Address
        Ramesh Kumar
        Pune, Maharashtra, 411001
        COD: Collect Rs. 499
        Valmo
        SKU Size Qty Color Order No.
        GEAR-26MM-9T Free Size 1 Silver 555666777888_1
      `,
      // Page 2: Meesho Tax Invoice continuation using base Purchase Order No. (no _1)
      `
        TAX INVOICE Original For Recipient
        Purchase Order No.
        555666777888
        Invoice No.
        INV-8821
        Order Date
        10.12.2026
        Description HSN Qty Gross Amount Discount Taxable Value Taxes Total
        Brush Cutter Gear Head 843290 1 Rs.499.00 Rs.0.00 Rs.422.88 IGST @18.0% Rs.76.12 Rs.499.00
        Total Rs.76.12 Rs.499.00
      `,
      // Page 3: Two individual Meesho orders in one page
      `
        Customer Address
        Sunita Devi
        Lucknow, Uttar Pradesh, 226001
        Prepaid
        Delhivery
        SKU Size Qty Color Order No.
        TRIM-LINE-3MM Free Size 2 Orange 111000222333_1
        Total Rs. 320.00

        Customer Address
        Vikram Joshi
        Indore, Madhya Pradesh, 452001
        COD
        Xpressbees
        SKU Size Qty Color Order No.
        NOZZLE-4HOLE Free Size 1 Black 444555666777_1
        Total Rs. 249.00
      `,
    ];

    const parsed = parseLabelPages(bulkPages, {
      marketplaceSlug: 'meesho',
      sourceFileName: 'Bulk_Daily_Orders.pdf',
    });

    expect(parsed).toHaveLength(3);
    expect(parsed[0].marketplaceOrderId).toBe('555666777888_1');
    expect(parsed[0].sellingPrice).toBe(499);
    expect(parsed[0].invoiceNumber).toBe('INV-8821');
    expect(parsed[0].hsnCode).toBe('843290');
    expect(parsed[0].shippingState).toBe('Maharashtra');
    expect(parsed[0].sourceFileName).toBe('Bulk_Daily_Orders.pdf');

    expect(parsed[1].marketplaceOrderId).toBe('111000222333_1');
    expect(parsed[1].quantity).toBe(2);
    expect(parsed[1].shippingState).toBe('Uttar Pradesh');

    expect(parsed[2].marketplaceOrderId).toBe('444555666777_1');
    expect(parsed[2].shippingState).toBe('Madhya Pradesh');

    // Also test Flipkart 2-labels-per-page "Ship To" splitting
    const fkMultiPage = `
      Ship To
      Anil Sharma
      Jaipur, Rajasthan - 302001
      OD9000000000000001
      SKU: SKU-A Qty: 1

      Ship To
      Meera Iyer
      Chennai, Tamil Nadu - 600001
      OD9000000000000002
      SKU: SKU-B Qty: 2
    `;
    const fkBulk = parseLabelPages([fkMultiPage], {
      marketplaceSlug: 'flipkart',
      knownSkus: ['SKU-A', 'SKU-B'],
    });
    expect(fkBulk).toHaveLength(2);
    expect(fkBulk[0].marketplaceOrderId).toBe('OD9000000000000001');
    expect(fkBulk[0].shippingState).toBe('Rajasthan');
    expect(fkBulk[1].marketplaceOrderId).toBe('OD9000000000000002');
    expect(fkBulk[1].shippingState).toBe('Tamil Nadu');
    expect(detectMarketplaceFromPages([fkMultiPage])).toBe('flipkart');
  });
});

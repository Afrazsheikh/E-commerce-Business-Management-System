import { describe, expect, it } from 'vitest';
import { parseLabelPages } from './parser';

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
});

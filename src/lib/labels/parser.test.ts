import { describe, expect, it } from 'vitest';
import { parseLabelPages } from './parser';

describe('Daily Shipping Label PDF Text Parser', () => {
  it('extracts Meesho label fields (Sub Order No, SKU, Qty, State, Pincode, Courier, COD)', () => {
    const meeshoPage = `
      Customer Address
      Priya Verma
      Flat 402, MG Road, Pune
      Maharashtra - 411001
      Cash on Delivery
      Valmo
      AWB: VLM9988776655
      Sub Order No: 549201938471_1
      Order Date: 13/12/2026
      Product Details
      SKU Size Qty Color Order No.
      TSHIRT-BLK-M M 2 Black 549201938471_1
      Total ₹998.00
    `;

    const parsed = parseLabelPages([meeshoPage], {
      marketplaceSlug: 'meesho',
      knownSkus: ['TSHIRT-BLK-M', 'TSHIRT-BLK-L'],
    });

    expect(parsed).toHaveLength(1);
    expect(parsed[0].marketplaceOrderId).toBe('549201938471_1');
    expect(parsed[0].skuRaw).toBe('TSHIRT-BLK-M');
    expect(parsed[0].quantity).toBe(2);
    expect(parsed[0].shippingState).toBe('Maharashtra');
    expect(parsed[0].shippingStateCode).toBe('27');
    expect(parsed[0].shippingPincode).toBe('411001');
    expect(parsed[0].courier).toBe('Valmo');
    expect(parsed[0].awb).toBe('VLM9988776655');
    expect(parsed[0].paymentMode).toBe('COD');
    expect(parsed[0].orderDate).toBe('2026-12-13');
    expect(parsed[0].sellingPrice).toBe(998);
  });

  it('splits 4-in-1 multi-label page and deduplicates same order across label + invoice pages', () => {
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
      Grand Total Rs. 599.00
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
      Ship To: Rahul Nair, Bengaluru, Karnataka - 560001
      Ekart Logistics
      OD4321987654321000
      SKU: BOTTLE-SLV-1L Qty: 1
    `;
    const amzPage = `
      Ship To: Karan Singh, New Delhi - 110001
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

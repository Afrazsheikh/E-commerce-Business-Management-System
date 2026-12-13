import { describe, expect, it } from 'vitest';
import { calculateProfitAndLoss, computeInventoryFromMovements } from './engine';
import type {
  Expense,
  InventoryMovement,
  Order,
  OrderItem,
  Product,
  ReturnClaim,
  ReturnItem,
  ReturnRecord,
  Settlement,
} from '@/types/database';

const OWNER = 'owner-1';
const WH = 'wh-1';
const MP_FK = 'mp-flipkart';

const baseProduct: Product = {
  id: 'prod-1',
  owner_id: OWNER,
  product_name: 'Cotton Kurta',
  product_group: 'Cotton Kurta',
  variant_label: 'Blue / M',
  sku: 'KURTA-BLU-M',
  category: 'Apparel',
  description: '',
  hsn_code: '6204',
  gst_rate: 5,
  purchase_cost: 300,
  selling_price: 600,
  opening_stock: 0,
  minimum_stock_alert: 10,
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

function makeMovement(
  overrides: Partial<InventoryMovement>
): InventoryMovement {
  return {
    id: `mv-${Math.random().toString(36).slice(2)}`,
    owner_id: OWNER,
    product_id: baseProduct.id,
    sku: baseProduct.sku,
    warehouse_id: WH,
    movement_type: 'purchase_received',
    bucket: 'sellable',
    quantity_delta: 0,
    unit_cost: 300,
    total_cost: 0,
    movement_date: '2026-01-01T00:00:00Z',
    reference_type: 'purchase',
    reference_id: null,
    reference_code: 'PUR-001',
    idempotency_key: null,
    reason: '',
    notes: '',
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-1',
    owner_id: OWNER,
    internal_order_number: 'ORD-001',
    marketplace_id: MP_FK,
    marketplace_name: 'Flipkart',
    marketplace_order_id: 'FK-1001',
    order_date: '2026-01-05',
    order_status: 'delivered',
    customer_name: 'Rohan',
    customer_reference: '',
    shipping_state: 'Maharashtra',
    shipping_state_code: '27',
    shipping_pincode: '400001',
    is_interstate: false,
    warehouse_id: WH,
    settlement_status: 'unsettled',
    delivered_at: '2026-01-07T00:00:00Z',
    cancelled_at: null,
    order_notes: '',
    is_deleted: false,
    created_at: '2026-01-05T00:00:00Z',
    ...overrides,
  };
}

function makeOrderItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: 'oi-1',
    owner_id: OWNER,
    order_id: 'ord-1',
    product_id: baseProduct.id,
    sku: baseProduct.sku,
    product_name: baseProduct.product_name,
    quantity: 10,
    selling_price: 600,
    discount: 0,
    taxable_value: 6000,
    gst_rate: 0,
    cgst_amount: 0,
    sgst_amount: 0,
    igst_amount: 0,
    gst_amount: 0,
    product_cost_snapshot: 300,
    commission: 0,
    forward_shipping_fee: 0,
    closing_fee: 0,
    collection_fee: 0,
    other_marketplace_fees: 0,
    gst_on_marketplace_fees: 0,
    marketplace_fee_itc_eligible: false,
    other_direct_costs: 0,
    settlement_amount: 6000,
    ...overrides,
  };
}

describe('E-Commerce Accounting & Inventory Ledger Engine (12 Business Scenarios)', () => {
  it('Test 1: Purchase 100 products at ₹300 each -> sellable inventory is 100', () => {
    const movements = [
      makeMovement({
        movement_type: 'purchase_received',
        bucket: 'sellable',
        quantity_delta: 100,
        unit_cost: 300,
        total_cost: 30000,
      }),
    ];
    const balance = computeInventoryFromMovements(baseProduct, movements);
    expect(balance.sellableQty).toBe(100);
    expect(balance.availableQty).toBe(100);
    expect(balance.sellableValue).toBe(30000);
  });

  it('Test 2: Sell 10 products -> inventory becomes 90', () => {
    const movements = [
      makeMovement({ movement_type: 'purchase_received', bucket: 'sellable', quantity_delta: 100 }),
      makeMovement({ movement_type: 'delivered_sale', bucket: 'sellable', quantity_delta: -10 }),
    ];
    const balance = computeInventoryFromMovements(baseProduct, movements);
    expect(balance.sellableQty).toBe(90);
    expect(balance.availableQty).toBe(90);
  });

  it('Test 3: Customer returns 3 good products -> inventory becomes 93 after inspection', () => {
    const movements = [
      makeMovement({ movement_type: 'purchase_received', bucket: 'sellable', quantity_delta: 100 }),
      makeMovement({ movement_type: 'delivered_sale', bucket: 'sellable', quantity_delta: -10 }),
      makeMovement({ movement_type: 'customer_return_received', bucket: 'sellable', quantity_delta: 3 }),
    ];
    const balance = computeInventoryFromMovements(baseProduct, movements);
    expect(balance.sellableQty).toBe(93);
  });

  it('Test 4: Customer returns 2 damaged products -> sellable inventory does not increase by 2', () => {
    const movements = [
      makeMovement({ movement_type: 'purchase_received', bucket: 'sellable', quantity_delta: 100 }),
      makeMovement({ movement_type: 'delivered_sale', bucket: 'sellable', quantity_delta: -10 }),
      makeMovement({ movement_type: 'customer_return_received', bucket: 'sellable', quantity_delta: 3 }),
      makeMovement({ movement_type: 'damaged_stock', bucket: 'damaged', quantity_delta: 2 }),
    ];
    const balance = computeInventoryFromMovements(baseProduct, movements);
    expect(balance.sellableQty).toBe(93);
    expect(balance.damagedQty).toBe(2);
    expect(balance.damagedValue).toBe(600);
  });

  it('Test 5: One wrong product is received -> original SKU sellable stock is not restored', () => {
    const movements = [
      makeMovement({ movement_type: 'purchase_received', bucket: 'sellable', quantity_delta: 100 }),
      makeMovement({ movement_type: 'delivered_sale', bucket: 'sellable', quantity_delta: -10 }),
      makeMovement({ movement_type: 'wrong_product_received', bucket: 'wrong_item', quantity_delta: 1, unit_cost: 0 }),
      makeMovement({ movement_type: 'missing_stock', bucket: 'missing', quantity_delta: 1, unit_cost: 300 }),
    ];
    const balance = computeInventoryFromMovements(baseProduct, movements);
    expect(balance.sellableQty).toBe(90);
    expect(balance.wrongItemQty).toBe(1);
    expect(balance.missingQty).toBe(1);
  });

  it('Test 6: RTO order returns in good condition with zero return fee -> no sales revenue recognized & stock restored', () => {
    const movements = [
      makeMovement({ movement_type: 'purchase_received', bucket: 'sellable', quantity_delta: 100 }),
      // Shipped reserved then released, or RTO good return after dispatch
      makeMovement({ movement_type: 'stock_reserved', bucket: 'reserved', quantity_delta: 2 }),
      makeMovement({ movement_type: 'stock_released', bucket: 'reserved', quantity_delta: -2 }),
    ];
    const balance = computeInventoryFromMovements(baseProduct, movements);
    expect(balance.sellableQty).toBe(100);
    expect(balance.reservedQty).toBe(0);

    const rtoOrder = makeOrder({ id: 'ord-rto', order_status: 'rto' });
    const rtoItem = makeOrderItem({ id: 'oi-rto', order_id: 'ord-rto', quantity: 2, taxable_value: 1200 });
    const rtoReturn: ReturnRecord = {
      id: 'ret-rto',
      owner_id: OWNER,
      return_number: 'RET-RTO-1',
      order_id: 'ord-rto',
      marketplace_id: MP_FK,
      return_date: '2026-01-08',
      return_type: 'rto',
      return_reason: 'Customer unavailable',
      return_shipping_fee: 0,
      other_marketplace_charges: 0,
      marketplace_fee_gst: 0,
      physical_received_date: '2026-01-10',
      inspection_status: 'inspected',
      notes: '',
      created_at: '2026-01-08T00:00:00Z',
    };
    const rtoReturnItem: ReturnItem = {
      id: 'ri-rto',
      owner_id: OWNER,
      return_id: 'ret-rto',
      order_item_id: 'oi-rto',
      product_id: baseProduct.id,
      sku: baseProduct.sku,
      return_quantity: 2,
      refund_amount: 0,
      taxable_reversal: 0,
      gst_reversal: 0,
      product_cost_snapshot: 300,
      product_condition: 'good_resellable',
      wrong_item_description: '',
      inventory_processed: true,
      inspected_at: '2026-01-10T00:00:00Z',
    };

    const pnl = calculateProfitAndLoss({
      orders: [rtoOrder],
      orderItems: [rtoItem],
      returns: [rtoReturn],
      returnItems: [rtoReturnItem],
      claims: [],
      expenses: [],
    });

    expect(pnl.netSalesExclGst).toBe(0);
    expect(pnl.netCogs).toBe(0);
    expect(pnl.returnAndRtoExpenses).toBe(0);
    expect(pnl.operatingNetProfit).toBe(0);
  });

  it('Test 7: RTO has a shipping charge of ₹50 -> actual expense is recorded once', () => {
    const rtoOrder = makeOrder({ id: 'ord-rto-2', order_status: 'rto' });
    const rtoItem = makeOrderItem({ id: 'oi-rto-2', order_id: 'ord-rto-2', quantity: 1, taxable_value: 600 });
    const rtoReturn: ReturnRecord = {
      id: 'ret-rto-2',
      owner_id: OWNER,
      return_number: 'RET-RTO-2',
      order_id: 'ord-rto-2',
      marketplace_id: MP_FK,
      return_date: '2026-01-08',
      return_type: 'rto',
      return_reason: 'RTO',
      return_shipping_fee: 50,
      other_marketplace_charges: 0,
      marketplace_fee_gst: 0,
      physical_received_date: '2026-01-10',
      inspection_status: 'inspected',
      notes: '',
      created_at: '2026-01-08T00:00:00Z',
    };

    const pnl = calculateProfitAndLoss({
      orders: [rtoOrder],
      orderItems: [rtoItem],
      returns: [rtoReturn],
      returnItems: [],
      claims: [],
      expenses: [],
    });

    expect(pnl.netSalesExclGst).toBe(0);
    expect(pnl.returnAndRtoExpenses).toBe(50);
    expect(pnl.operatingNetProfit).toBe(-50);
  });

  it('Test 8: Marketplace claim of ₹500 is pending -> ₹500 is NOT counted as received income', () => {
    const pendingClaim: ReturnClaim = {
      id: 'cl-1',
      owner_id: OWNER,
      return_id: 'ret-1',
      return_item_id: 'ri-1',
      marketplace_id: MP_FK,
      claim_reference: 'CLM-101',
      filed_date: '2026-01-12',
      claim_amount: 500,
      approved_amount: 0,
      actual_recovery_amount: 0,
      recovery_date: null,
      claim_status: 'pending',
      evidence_notes: '',
      created_at: '2026-01-12T00:00:00Z',
    };

    const pnl = calculateProfitAndLoss({
      orders: [],
      orderItems: [],
      returns: [],
      returnItems: [],
      claims: [pendingClaim],
      expenses: [],
    });

    expect(pnl.pendingClaimAmount).toBe(500);
    expect(pnl.actualClaimRecoveries).toBe(0);
    expect(pnl.operatingNetProfit).toBe(0);
  });

  it('Test 9: Claim of ₹500 is recovered -> actual recovery is recorded once', () => {
    const recoveredClaim: ReturnClaim = {
      id: 'cl-2',
      owner_id: OWNER,
      return_id: 'ret-1',
      return_item_id: 'ri-1',
      marketplace_id: MP_FK,
      claim_reference: 'CLM-102',
      filed_date: '2026-01-12',
      claim_amount: 500,
      approved_amount: 500,
      actual_recovery_amount: 500,
      recovery_date: '2026-01-20',
      claim_status: 'recovered',
      evidence_notes: '',
      created_at: '2026-01-12T00:00:00Z',
    };

    const pnl = calculateProfitAndLoss({
      orders: [],
      orderItems: [],
      returns: [],
      returnItems: [],
      claims: [recoveredClaim],
      expenses: [],
    });

    expect(pnl.actualClaimRecoveries).toBe(500);
    expect(pnl.operatingNetProfit).toBe(500);
  });

  it('Test 10: Change product purchase price from ₹300 to ₹350 -> old order profit remains unchanged', () => {
    const updatedProduct: Product = { ...baseProduct, purchase_cost: 350 };
    const order = makeOrder();
    const orderItem = makeOrderItem({ product_cost_snapshot: 300 }); // Snapshot preserved!

    const pnl = calculateProfitAndLoss({
      products: [updatedProduct],
      orders: [order],
      orderItems: [orderItem],
      returns: [],
      returnItems: [],
      claims: [],
      expenses: [],
    });

    expect(pnl.netSalesExclGst).toBe(6000);
    expect(pnl.netCogs).toBe(3000); // 10 * 300, NOT 10 * 350!
    expect(pnl.operatingNetProfit).toBe(3000);
  });

  it('Test 11: Customer return is processed -> sales and COGS are reversed correctly (incl. damaged without double deduction)', () => {
    const order = makeOrder({ order_status: 'customer_returned' });
    const orderItem = makeOrderItem({ quantity: 10, taxable_value: 6000, product_cost_snapshot: 300 });
    const ret: ReturnRecord = {
      id: 'ret-11',
      owner_id: OWNER,
      return_number: 'RET-11',
      order_id: order.id,
      marketplace_id: MP_FK,
      return_date: '2026-01-10',
      return_type: 'customer_return',
      return_reason: 'Size issue + 1 damaged',
      return_shipping_fee: 100,
      other_marketplace_charges: 0,
      marketplace_fee_gst: 0,
      physical_received_date: '2026-01-12',
      inspection_status: 'inspected',
      notes: '',
      created_at: '2026-01-10T00:00:00Z',
    };
    const goodRetItem: ReturnItem = {
      id: 'ri-good',
      owner_id: OWNER,
      return_id: ret.id,
      order_item_id: orderItem.id,
      product_id: baseProduct.id,
      sku: baseProduct.sku,
      return_quantity: 3,
      refund_amount: 1800,
      taxable_reversal: 1800,
      gst_reversal: 0,
      product_cost_snapshot: 300,
      product_condition: 'good_resellable',
      wrong_item_description: '',
      inventory_processed: true,
      inspected_at: '2026-01-12T00:00:00Z',
    };
    const damagedRetItem: ReturnItem = {
      id: 'ri-dmg',
      owner_id: OWNER,
      return_id: ret.id,
      order_item_id: orderItem.id,
      product_id: baseProduct.id,
      sku: baseProduct.sku,
      return_quantity: 2,
      refund_amount: 1200,
      taxable_reversal: 1200,
      gst_reversal: 0,
      product_cost_snapshot: 300,
      product_condition: 'damaged',
      wrong_item_description: '',
      inventory_processed: true,
      inspected_at: '2026-01-12T00:00:00Z',
    };

    const pnl = calculateProfitAndLoss({
      orders: [order],
      orderItems: [orderItem],
      returns: [ret],
      returnItems: [goodRetItem, damagedRetItem],
      claims: [],
      expenses: [],
    });

    // 10 sold (6000) - 5 returned (3000) = 3000 Net Sales (5 kept units)
    expect(pnl.netSalesExclGst).toBe(3000);
    // Gross COGS 3000 - 1500 reversed = 1500 Net COGS (5 kept units * 300)
    expect(pnl.netCogs).toBe(1500);
    // 2 damaged units written off once = 600
    expect(pnl.confirmedInventoryWriteOffs).toBe(600);
    // Return shipping = 100
    expect(pnl.returnAndRtoExpenses).toBe(100);
    // Operating profit = 3000 - 1500 - 600 - 100 = 800
    expect(pnl.operatingNetProfit).toBe(800);
  });

  it('Test 12: Monthly P&L does not double-count settlements, product purchases, ITC GST, fees or expenses', () => {
    const order = makeOrder();
    const orderItem = makeOrderItem({
      quantity: 10,
      taxable_value: 6000,
      product_cost_snapshot: 300,
      commission: 600,
      forward_shipping_fee: 200,
      gst_on_marketplace_fees: 144,
      marketplace_fee_itc_eligible: true, // Recoverable ITC -> should NOT reduce profit!
    });

    const expenses: Expense[] = [
      {
        id: 'exp-purchase',
        owner_id: OWNER,
        expense_number: 'EXP-1',
        expense_date: '2026-01-02',
        category: 'product_purchase', // Must be excluded (handled via COGS)
        description: 'Inventory buy',
        marketplace_id: null,
        amount_before_gst: 30000,
        gst_rate: 5,
        gst_amount: 1500,
        cgst_amount: 750,
        sgst_amount: 750,
        igst_amount: 0,
        total_amount: 31500,
        itc_eligible: true,
        invoice_number: 'INV-1',
        payment_status: 'paid',
        notes: '',
        created_at: '2026-01-02T00:00:00Z',
      },
      {
        id: 'exp-ads',
        owner_id: OWNER,
        expense_number: 'EXP-2',
        expense_date: '2026-01-06',
        category: 'advertising',
        description: 'Flipkart Ads',
        marketplace_id: MP_FK,
        amount_before_gst: 500,
        gst_rate: 18,
        gst_amount: 90,
        cgst_amount: 45,
        sgst_amount: 45,
        igst_amount: 0,
        total_amount: 590,
        itc_eligible: true, // Recoverable ITC -> only ₹500 is expense!
        invoice_number: 'INV-2',
        payment_status: 'paid',
        notes: '',
        created_at: '2026-01-06T00:00:00Z',
      },
    ];

    const settlement: Settlement = {
      id: 'set-1',
      owner_id: OWNER,
      settlement_number: 'SET-1',
      marketplace_id: MP_FK,
      settlement_reference: 'NEFT-999',
      settlement_date: '2026-01-15',
      gross_sales: 6000,
      refunds: 0,
      commission: 600,
      shipping_charges: 200,
      other_fees: 0,
      gst_on_fees: 144,
      tds_amount: 60,
      tcs_amount: 60,
      other_deductions: 0,
      net_payout: 4936,
      actual_bank_received: 4936,
      difference: 0,
      notes: '',
      created_at: '2026-01-15T00:00:00Z',
    };

    const pnl = calculateProfitAndLoss({
      orders: [order],
      orderItems: [orderItem],
      returns: [],
      returnItems: [],
      claims: [],
      expenses,
      settlements: [settlement],
    });

    // Net sales = 6000 (NOT 6000 + 4936 settlement!)
    expect(pnl.netSalesExclGst).toBe(6000);
    // Net COGS = 3000 (NOT 3000 + 30000 product_purchase!)
    expect(pnl.netCogs).toBe(3000);
    // Fees = 600 + 200 = 800; fee GST 144 is ITC eligible so nonRecoverableFeeGst = 0
    expect(pnl.nonRecoverableFeeGst).toBe(0);
    expect(pnl.recoverableFeeGstItc).toBe(144);
    // Ads = 500 (excluding recoverable 90 ITC)
    expect(pnl.advertisingExpenses).toBe(500);
    // Net Profit = 6000 - 3000 - 800 - 500 = 1700
    expect(pnl.operatingNetProfit).toBe(1700);
    // Settlement tracked separately
    expect(pnl.settlementActualBankReceived).toBe(4936);
    expect(pnl.settlementTdsTcs).toBe(120);
  });
});

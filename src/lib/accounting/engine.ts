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
import { round2 } from './gst';

export interface InventoryLedgerBalance {
  productId: string;
  sku: string;
  sellableQty: number;
  damagedQty: number;
  reservedQty: number;
  missingQty: number;
  wrongItemQty: number;
  availableQty: number;
  averageCost: number;
  sellableValue: number;
  damagedValue: number;
}

export interface ProductProfitRow {
  productId: string;
  sku: string;
  productName: string;
  unitsSold: number;
  unitsReturned: number;
  unitsRto: number;
  netUnitsSold: number;
  grossSalesExclGst: number;
  salesReversalsExclGst: number;
  netSalesExclGst: number;
  grossCogs: number;
  cogsReversal: number;
  netCogs: number;
  commission: number;
  forwardShipping: number;
  closingAndCollectionFees: number;
  otherMarketplaceFees: number;
  nonRecoverableFeeGst: number;
  directCosts: number;
  returnCharges: number;
  inventoryWriteOffs: number;
  claimRecoveries: number;
  contributionProfit: number;
  profitMarginPct: number;
}

export interface MarketplaceProfitRow {
  marketplaceId: string;
  marketplaceName: string;
  totalOrders: number;
  deliveredOrders: number;
  returnedOrders: number;
  rtoOrders: number;
  cancelledOrders: number;
  grossSalesExclGst: number;
  salesReversalsExclGst: number;
  netSalesExclGst: number;
  netCogs: number;
  marketplaceFees: number;
  nonRecoverableFeeGst: number;
  returnAndRtoExpenses: number;
  marketplaceDirectExpenses: number;
  inventoryWriteOffs: number;
  claimRecoveries: number;
  netProfit: number;
  profitMarginPct: number;
}

export interface ProfitAndLossSummary {
  grossSalesExclGst: number;
  salesReversalsExclGst: number;
  discountsTotal: number;
  netSalesExclGst: number;
  outputGstCollected: number;
  outputGstReversed: number;
  netOutputGst: number;

  grossCogs: number;
  cogsReversal: number;
  netCogs: number;
  grossProfit: number;

  marketplaceCommissions: number;
  forwardShippingFees: number;
  closingAndCollectionFees: number;
  otherMarketplaceFees: number;
  nonRecoverableFeeGst: number;
  recoverableFeeGstItc: number;
  otherDirectOrderCosts: number;

  returnAndRtoExpenses: number;
  advertisingExpenses: number;
  packagingExpenses: number;
  labourExpenses: number;
  warehouseExpenses: number;
  otherOperatingExpenses: number;
  totalOperatingExpenses: number;

  confirmedInventoryWriteOffs: number;
  actualClaimRecoveries: number;
  pendingClaimAmount: number;

  operatingNetProfit: number;
  profitMarginPct: number;

  // Cash Reconciliation (Strictly separate from P&L revenue/profit)
  settlementExpectedPayout: number;
  settlementActualBankReceived: number;
  settlementDifference: number;
  settlementTdsTcs: number;

  // GST Input / Output overview
  inputGstFromExpenses: number;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  customerReturnCount: number;
  rtoOrderCount: number;

  productBreakdown: ProductProfitRow[];
  marketplaceBreakdown: MarketplaceProfitRow[];
}

export interface AccountingDataset {
  products?: Product[];
  orders: Order[];
  orderItems: OrderItem[];
  allOrdersLookup?: Order[];
  allOrderItemsLookup?: OrderItem[];
  returns: ReturnRecord[];
  returnItems: ReturnItem[];
  claims: ReturnClaim[];
  expenses: Expense[];
  settlements?: Settlement[];
  manualWriteOffMovements?: InventoryMovement[];
}

/**
 * Computes authoritative SKU stock buckets and values strictly from inventory_movements ledger.
 */
export function computeInventoryFromMovements(
  product: Pick<Product, 'id' | 'sku' | 'purchase_cost'>,
  movements: InventoryMovement[]
): InventoryLedgerBalance {
  const relevant = movements.filter((m) => m.product_id === product.id);

  let sellableQty = 0;
  let damagedQty = 0;
  let reservedQty = 0;
  let missingQty = 0;
  let wrongItemQty = 0;
  let positiveCostSum = 0;
  let positiveQtySum = 0;

  for (const m of relevant) {
    const qty = Number(m.quantity_delta || 0);
    if (m.bucket === 'sellable') {
      sellableQty += qty;
      if (qty > 0) {
        positiveQtySum += qty;
        positiveCostSum += Number(m.total_cost || qty * Number(m.unit_cost || 0));
      }
    } else if (m.bucket === 'damaged') {
      damagedQty += qty;
    } else if (m.bucket === 'reserved') {
      reservedQty += qty;
    } else if (m.bucket === 'missing') {
      missingQty += qty;
    } else if (m.bucket === 'wrong_item') {
      wrongItemQty += qty;
    }
  }

  const availableQty = sellableQty - reservedQty;
  const averageCost =
    positiveQtySum > 0
      ? round2(positiveCostSum / positiveQtySum)
      : round2(Number(product.purchase_cost || 0));
  const valuationUnitCost = round2(Number(product.purchase_cost || averageCost));

  return {
    productId: product.id,
    sku: product.sku,
    sellableQty,
    damagedQty,
    reservedQty,
    missingQty,
    wrongItemQty,
    availableQty,
    averageCost,
    sellableValue: round2(sellableQty * valuationUnitCost),
    damagedValue: round2(damagedQty * valuationUnitCost),
  };
}

const DELIVERED_REVENUE_STATUSES = new Set(['delivered', 'customer_returned', 'replacement']);
const WRITE_OFF_CONDITIONS = new Set(['damaged', 'wrong_product', 'empty_box', 'missing']);

/**
 * Centralized Accounting & Profit-and-Loss Engine.
 * Guarantees zero double-counting of settlements, purchases vs COGS, returns, GST, or pending claims.
 */
export function calculateProfitAndLoss(dataset: AccountingDataset): ProfitAndLossSummary {
  const {
    orders,
    orderItems,
    allOrdersLookup,
    allOrderItemsLookup,
    returns,
    returnItems,
    claims,
    expenses,
    settlements = [],
    manualWriteOffMovements = [],
  } = dataset;

  const activeOrders = orders.filter((o) => !o.is_deleted);
  const lookupOrders = (allOrdersLookup || orders).filter((o) => !o.is_deleted);
  const lookupItems = allOrderItemsLookup || orderItems;
  const orderMap = new Map<string, Order>(lookupOrders.map((o) => [o.id, o]));
  const orderItemMap = new Map<string, OrderItem>(lookupItems.map((oi) => [oi.id, oi]));
  const returnMap = new Map<string, ReturnRecord>(returns.map((r) => [r.id, r]));

  let grossSalesExclGst = 0;
  let salesReversalsExclGst = 0;
  let discountsTotal = 0;
  let outputGstCollected = 0;
  let outputGstReversed = 0;

  let grossCogs = 0;
  let cogsReversal = 0;

  let marketplaceCommissions = 0;
  let forwardShippingFees = 0;
  let closingAndCollectionFees = 0;
  let otherMarketplaceFees = 0;
  let nonRecoverableFeeGst = 0;
  let recoverableFeeGstItc = 0;
  let otherDirectOrderCosts = 0;

  let returnAndRtoExpenses = 0;
  let confirmedInventoryWriteOffs = 0;
  let actualClaimRecoveries = 0;
  let pendingClaimAmount = 0;

  // Aggregation maps for Product-wise and Marketplace-wise reports
  const productAgg = new Map<string, ProductProfitRow>();
  const mpAgg = new Map<string, MarketplaceProfitRow>();

  const ensureProductRow = (productId: string, sku: string, productName: string): ProductProfitRow => {
    let row = productAgg.get(productId);
    if (!row) {
      row = {
        productId,
        sku,
        productName,
        unitsSold: 0,
        unitsReturned: 0,
        unitsRto: 0,
        netUnitsSold: 0,
        grossSalesExclGst: 0,
        salesReversalsExclGst: 0,
        netSalesExclGst: 0,
        grossCogs: 0,
        cogsReversal: 0,
        netCogs: 0,
        commission: 0,
        forwardShipping: 0,
        closingAndCollectionFees: 0,
        otherMarketplaceFees: 0,
        nonRecoverableFeeGst: 0,
        directCosts: 0,
        returnCharges: 0,
        inventoryWriteOffs: 0,
        claimRecoveries: 0,
        contributionProfit: 0,
        profitMarginPct: 0,
      };
      productAgg.set(productId, row);
    }
    return row;
  };

  const ensureMpRow = (marketplaceId: string, marketplaceName: string): MarketplaceProfitRow => {
    let row = mpAgg.get(marketplaceId);
    if (!row) {
      row = {
        marketplaceId,
        marketplaceName,
        totalOrders: 0,
        deliveredOrders: 0,
        returnedOrders: 0,
        rtoOrders: 0,
        cancelledOrders: 0,
        grossSalesExclGst: 0,
        salesReversalsExclGst: 0,
        netSalesExclGst: 0,
        netCogs: 0,
        marketplaceFees: 0,
        nonRecoverableFeeGst: 0,
        returnAndRtoExpenses: 0,
        marketplaceDirectExpenses: 0,
        inventoryWriteOffs: 0,
        claimRecoveries: 0,
        netProfit: 0,
        profitMarginPct: 0,
      };
      mpAgg.set(marketplaceId, row);
    }
    return row;
  };

  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let customerReturnCount = 0;
  let rtoOrderCount = 0;

  for (const ord of activeOrders) {
    const mpRow = ensureMpRow(ord.marketplace_id, ord.marketplace_name);
    mpRow.totalOrders += 1;

    if (DELIVERED_REVENUE_STATUSES.has(ord.order_status)) {
      deliveredOrders += 1;
      mpRow.deliveredOrders += 1;
    }
    if (ord.order_status === 'cancelled') {
      cancelledOrders += 1;
      mpRow.cancelledOrders += 1;
    }
    if (ord.order_status === 'customer_returned') {
      customerReturnCount += 1;
      mpRow.returnedOrders += 1;
    }
    if (ord.order_status === 'rto') {
      rtoOrderCount += 1;
      mpRow.rtoOrders += 1;
    }
  }

  // 1. Delivered Order Items -> Gross Sales, Output GST, Snapshot COGS, Marketplace Fees
  for (const item of orderItems) {
    const ord = orderMap.get(item.order_id);
    if (!ord) continue;

    const pRow = ensureProductRow(item.product_id, item.sku, item.product_name);
    const mpRow = ensureMpRow(ord.marketplace_id, ord.marketplace_name);

    if (ord.order_status === 'rto') {
      pRow.unitsRto += Number(item.quantity || 0);
      // RTO orders NEVER generate delivered revenue or COGS
      continue;
    }

    if (!DELIVERED_REVENUE_STATUSES.has(ord.order_status)) {
      continue;
    }

    const qty = Number(item.quantity || 0);
    const taxable = Number(item.taxable_value || 0);
    const gstAmt = Number(item.gst_amount || 0);
    const discount = Number(item.discount || 0);
    const cogs = round2(qty * Number(item.product_cost_snapshot || 0));

    const comm = Number(item.commission || 0);
    const ship = Number(item.forward_shipping_fee || 0);
    const closeAndColl = Number(item.closing_fee || 0) + Number(item.collection_fee || 0);
    const otherMp = Number(item.other_marketplace_fees || 0);
    const feeGst = Number(item.gst_on_marketplace_fees || 0);
    const direct = Number(item.other_direct_costs || 0);

    grossSalesExclGst += taxable;
    discountsTotal += discount;
    outputGstCollected += gstAmt;
    grossCogs += cogs;

    marketplaceCommissions += comm;
    forwardShippingFees += ship;
    closingAndCollectionFees += closeAndColl;
    otherMarketplaceFees += otherMp;
    otherDirectOrderCosts += direct;

    if (item.marketplace_fee_itc_eligible) {
      recoverableFeeGstItc += feeGst;
    } else {
      nonRecoverableFeeGst += feeGst;
    }

    pRow.unitsSold += qty;
    pRow.grossSalesExclGst += taxable;
    pRow.grossCogs += cogs;
    pRow.commission += comm;
    pRow.forwardShipping += ship;
    pRow.closingAndCollectionFees += closeAndColl;
    pRow.otherMarketplaceFees += otherMp;
    pRow.nonRecoverableFeeGst += item.marketplace_fee_itc_eligible ? 0 : feeGst;
    pRow.directCosts += direct;

    mpRow.grossSalesExclGst += taxable;
    mpRow.netCogs += cogs;
    mpRow.marketplaceFees += comm + ship + closeAndColl + otherMp + direct;
    mpRow.nonRecoverableFeeGst += item.marketplace_fee_itc_eligible ? 0 : feeGst;
  }

  // 2. Returns & RTO -> Return charges (recorded once per return)
  const returnOrderIdsCounted = new Set<string>();
  for (const ret of returns) {
    const ord = orderMap.get(ret.order_id);
    if (!ord) continue;
    const mpRow = ensureMpRow(ord.marketplace_id, ord.marketplace_name);

    const retFee =
      Number(ret.return_shipping_fee || 0) +
      Number(ret.other_marketplace_charges || 0) +
      Number(ret.marketplace_fee_gst || 0);

    returnAndRtoExpenses += retFee;
    mpRow.returnAndRtoExpenses += retFee;

    if (ret.return_type !== 'rto' && ord.order_status !== 'customer_returned' && !returnOrderIdsCounted.has(ret.order_id)) {
      returnOrderIdsCounted.add(ret.order_id);
    }

    // Attribute return fee proportionally across return items for product P&L
    const itemsOfReturn = returnItems.filter((ri) => ri.return_id === ret.id);
    const totalRetQty = itemsOfReturn.reduce((acc, ri) => acc + Number(ri.return_quantity || 0), 0);
    if (totalRetQty > 0 && retFee > 0) {
      for (const ri of itemsOfReturn) {
        const oi = orderItemMap.get(ri.order_item_id);
        const pRow = ensureProductRow(ri.product_id, ri.sku, oi?.product_name || ri.sku);
        pRow.returnCharges += round2((retFee * Number(ri.return_quantity || 0)) / totalRetQty);
      }
    }
  }

  // 3. Return Items -> Sales Reversal, COGS Reversal & Confirmed Inventory Write-offs
  for (const ri of returnItems) {
    const ret = returnMap.get(ri.return_id);
    if (!ret) continue;
    const ord = orderMap.get(ret.order_id);
    if (!ord) continue;

    const oi = orderItemMap.get(ri.order_item_id);
    const pRow = ensureProductRow(ri.product_id, ri.sku, oi?.product_name || ri.sku);
    const mpRow = ensureMpRow(ord.marketplace_id, ord.marketplace_name);
    const retQty = Number(ri.return_quantity || 0);
    const unitSnapshotCost = Number(ri.product_cost_snapshot || oi?.product_cost_snapshot || 0);

    // Reverse revenue & COGS ONLY if original order had recognized delivered revenue (i.e. NOT RTO)
    if (ret.return_type !== 'rto' && DELIVERED_REVENUE_STATUSES.has(ord.order_status)) {
      const revExclGst =
        Number(ri.taxable_reversal || 0) > 0
          ? Number(ri.taxable_reversal)
          : oi && oi.quantity > 0
            ? round2((Number(oi.taxable_value) / oi.quantity) * retQty)
            : Number(ri.refund_amount || 0);

      const gstRev =
        Number(ri.gst_reversal || 0) > 0
          ? Number(ri.gst_reversal)
          : oi && oi.quantity > 0
            ? round2((Number(oi.gst_amount) / oi.quantity) * retQty)
            : 0;

      const cogsRev = round2(retQty * unitSnapshotCost);

      salesReversalsExclGst += revExclGst;
      outputGstReversed += gstRev;
      cogsReversal += cogsRev;

      pRow.unitsReturned += retQty;
      pRow.salesReversalsExclGst += revExclGst;
      pRow.cogsReversal += cogsRev;

      mpRow.salesReversalsExclGst += revExclGst;
      mpRow.netCogs -= cogsRev;
    }

    // Confirmed Inventory Loss / Write-off (when returned item is damaged, wrong, empty box, or missing)
    // Note: original COGS was either never deducted (RTO) or reversed above (Customer Return),
    // so booking write-off here accounts for the lost inventory EXACTLY ONCE.
    if (WRITE_OFF_CONDITIONS.has(ri.product_condition)) {
      const loss = round2(retQty * unitSnapshotCost);
      confirmedInventoryWriteOffs += loss;
      pRow.inventoryWriteOffs += loss;
      mpRow.inventoryWriteOffs += loss;
    }
  }

  // Also include standalone manual stock write-offs (not tied to return items to avoid double counting)
  for (const mv of manualWriteOffMovements) {
    if (mv.movement_type === 'stock_write_off' && mv.reference_type !== 'return') {
      const loss = round2(Math.abs(Number(mv.total_cost || 0)));
      confirmedInventoryWriteOffs += loss;
      const pRow = ensureProductRow(mv.product_id, mv.sku, mv.sku);
      pRow.inventoryWriteOffs += loss;
    }
  }

  // 4. Return Claims -> Only RECOVERED claims count in P&L; Pending claims are tracked separately
  const claimMapByReturnItem = new Map<string, ReturnClaim>();
  for (const cl of claims) {
    // Enforce uniqueness per return_item_id in case raw rows duplicate
    if (claimMapByReturnItem.has(cl.return_item_id)) continue;
    claimMapByReturnItem.set(cl.return_item_id, cl);

    const mpRow = mpAgg.get(cl.marketplace_id);

    if (cl.claim_status === 'recovered' && Number(cl.actual_recovery_amount || 0) > 0) {
      const rec = Number(cl.actual_recovery_amount);
      actualClaimRecoveries += rec;
      if (mpRow) mpRow.claimRecoveries += rec;

      const ri = returnItems.find((r) => r.id === cl.return_item_id);
      if (ri) {
        const pRow = productAgg.get(ri.product_id);
        if (pRow) pRow.claimRecoveries += rec;
      }
    } else if (
      cl.claim_status === 'pending' ||
      cl.claim_status === 'approved' ||
      cl.claim_status === 'partially_approved'
    ) {
      pendingClaimAmount += Number(cl.claim_amount || 0);
    }
  }

  // 5. Business Expenses
  // Rule: Exclude 'product_purchase' (handled via COGS) and exclude 'draft'/'cancelled'.
  // Rule: Recoverable ITC GST is NOT an operating expense; only amount_before_gst is expensed.
  let advertisingExpenses = 0;
  let packagingExpenses = 0;
  let labourExpenses = 0;
  let warehouseExpenses = 0;
  let otherOperatingExpenses = 0;
  let inputGstFromExpenses = 0;

  for (const exp of expenses) {
    if (exp.payment_status === 'draft' || exp.payment_status === 'cancelled') continue;
    if (exp.category === 'product_purchase') continue;

    const expCost = exp.itc_eligible
      ? Number(exp.amount_before_gst || 0)
      : Number(exp.total_amount || Number(exp.amount_before_gst || 0) + Number(exp.gst_amount || 0));

    if (exp.itc_eligible) {
      inputGstFromExpenses += Number(exp.gst_amount || 0);
    }

    switch (exp.category) {
      case 'advertising':
        advertisingExpenses += expCost;
        break;
      case 'packaging':
        packagingExpenses += expCost;
        break;
      case 'labour':
        labourExpenses += expCost;
        break;
      case 'warehouse':
        warehouseExpenses += expCost;
        break;
      case 'return_charges':
        returnAndRtoExpenses += expCost;
        break;
      default:
        otherOperatingExpenses += expCost;
        break;
    }

    if (exp.marketplace_id) {
      const mpRow = mpAgg.get(exp.marketplace_id);
      if (mpRow) {
        mpRow.marketplaceDirectExpenses += expCost;
      }
    }
  }

  // 6. Settlements (Cash Reconciliation ONLY)
  let settlementExpectedPayout = 0;
  let settlementActualBankReceived = 0;
  let settlementDifference = 0;
  let settlementTdsTcs = 0;

  for (const st of settlements) {
    settlementExpectedPayout += Number(st.net_payout || 0);
    settlementActualBankReceived += Number(st.actual_bank_received || 0);
    settlementDifference += Number(st.difference || 0);
    settlementTdsTcs += Number(st.tds_amount || 0) + Number(st.tcs_amount || 0);
  }

  const netSalesExclGst = round2(grossSalesExclGst - salesReversalsExclGst);
  const netOutputGst = round2(outputGstCollected - outputGstReversed);
  const netCogs = round2(grossCogs - cogsReversal);
  const grossProfit = round2(netSalesExclGst - netCogs);

  const totalMarketplaceFees = round2(
    marketplaceCommissions +
      forwardShippingFees +
      closingAndCollectionFees +
      otherMarketplaceFees +
      nonRecoverableFeeGst +
      otherDirectOrderCosts
  );

  const totalOperatingExpenses = round2(
    returnAndRtoExpenses +
      advertisingExpenses +
      packagingExpenses +
      labourExpenses +
      warehouseExpenses +
      otherOperatingExpenses
  );

  const operatingNetProfit = round2(
    grossProfit -
      totalMarketplaceFees -
      totalOperatingExpenses -
      confirmedInventoryWriteOffs +
      actualClaimRecoveries
  );

  const profitMarginPct = netSalesExclGst > 0 ? round2((operatingNetProfit / netSalesExclGst) * 100) : 0;

  // Finalize Product Breakdown
  const productBreakdown: ProductProfitRow[] = Array.from(productAgg.values()).map((row) => {
    const netUnitsSold = row.unitsSold - row.unitsReturned;
    const netSales = round2(row.grossSalesExclGst - row.salesReversalsExclGst);
    const pNetCogs = round2(row.grossCogs - row.cogsReversal);
    const fees =
      row.commission +
      row.forwardShipping +
      row.closingAndCollectionFees +
      row.otherMarketplaceFees +
      row.nonRecoverableFeeGst +
      row.directCosts;
    const contributionProfit = round2(
      netSales - pNetCogs - fees - row.returnCharges - row.inventoryWriteOffs + row.claimRecoveries
    );
    return {
      ...row,
      netUnitsSold,
      grossSalesExclGst: round2(row.grossSalesExclGst),
      salesReversalsExclGst: round2(row.salesReversalsExclGst),
      netSalesExclGst: netSales,
      grossCogs: round2(row.grossCogs),
      cogsReversal: round2(row.cogsReversal),
      netCogs: pNetCogs,
      contributionProfit,
      profitMarginPct: netSales > 0 ? round2((contributionProfit / netSales) * 100) : 0,
    };
  });

  // Finalize Marketplace Breakdown
  const marketplaceBreakdown: MarketplaceProfitRow[] = Array.from(mpAgg.values()).map((row) => {
    const netSales = round2(row.grossSalesExclGst - row.salesReversalsExclGst);
    const netProfit = round2(
      netSales -
        row.netCogs -
        row.marketplaceFees -
        row.nonRecoverableFeeGst -
        row.returnAndRtoExpenses -
        row.marketplaceDirectExpenses -
        row.inventoryWriteOffs +
        row.claimRecoveries
    );
    return {
      ...row,
      grossSalesExclGst: round2(row.grossSalesExclGst),
      salesReversalsExclGst: round2(row.salesReversalsExclGst),
      netSalesExclGst: netSales,
      netCogs: round2(row.netCogs),
      marketplaceFees: round2(row.marketplaceFees),
      nonRecoverableFeeGst: round2(row.nonRecoverableFeeGst),
      returnAndRtoExpenses: round2(row.returnAndRtoExpenses),
      marketplaceDirectExpenses: round2(row.marketplaceDirectExpenses),
      inventoryWriteOffs: round2(row.inventoryWriteOffs),
      claimRecoveries: round2(row.claimRecoveries),
      netProfit,
      profitMarginPct: netSales > 0 ? round2((netProfit / netSales) * 100) : 0,
    };
  });

  return {
    grossSalesExclGst: round2(grossSalesExclGst),
    salesReversalsExclGst: round2(salesReversalsExclGst),
    discountsTotal: round2(discountsTotal),
    netSalesExclGst,
    outputGstCollected: round2(outputGstCollected),
    outputGstReversed: round2(outputGstReversed),
    netOutputGst,
    grossCogs: round2(grossCogs),
    cogsReversal: round2(cogsReversal),
    netCogs,
    grossProfit,
    marketplaceCommissions: round2(marketplaceCommissions),
    forwardShippingFees: round2(forwardShippingFees),
    closingAndCollectionFees: round2(closingAndCollectionFees),
    otherMarketplaceFees: round2(otherMarketplaceFees),
    nonRecoverableFeeGst: round2(nonRecoverableFeeGst),
    recoverableFeeGstItc: round2(recoverableFeeGstItc),
    otherDirectOrderCosts: round2(otherDirectOrderCosts),
    returnAndRtoExpenses: round2(returnAndRtoExpenses),
    advertisingExpenses: round2(advertisingExpenses),
    packagingExpenses: round2(packagingExpenses),
    labourExpenses: round2(labourExpenses),
    warehouseExpenses: round2(warehouseExpenses),
    otherOperatingExpenses: round2(otherOperatingExpenses),
    totalOperatingExpenses,
    confirmedInventoryWriteOffs: round2(confirmedInventoryWriteOffs),
    actualClaimRecoveries: round2(actualClaimRecoveries),
    pendingClaimAmount: round2(pendingClaimAmount),
    operatingNetProfit,
    profitMarginPct,
    settlementExpectedPayout: round2(settlementExpectedPayout),
    settlementActualBankReceived: round2(settlementActualBankReceived),
    settlementDifference: round2(settlementDifference),
    settlementTdsTcs: round2(settlementTdsTcs),
    inputGstFromExpenses: round2(inputGstFromExpenses),
    totalOrders: activeOrders.length,
    deliveredOrders,
    cancelledOrders,
    customerReturnCount,
    rtoOrderCount,
    productBreakdown,
    marketplaceBreakdown,
  };
}

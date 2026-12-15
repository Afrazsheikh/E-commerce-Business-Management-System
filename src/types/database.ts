export type MarketplaceSlug = 'meesho' | 'flipkart' | 'amazon';

export type ProductStatus = 'active' | 'inactive' | 'archived';

export type OrderStatus =
  | 'new'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'customer_returned'
  | 'rto'
  | 'replacement';

export type ReturnType =
  | 'customer_return'
  | 'rto'
  | 'wrong_product_return'
  | 'empty_box_return'
  | 'damaged_product_return'
  | 'missing_product'
  | 'replacement';

export type ProductCondition =
  | 'good_resellable'
  | 'damaged'
  | 'wrong_product'
  | 'empty_box'
  | 'missing'
  | 'under_inspection';

export type InspectionStatus =
  | 'pending'
  | 'received_pending_inspection'
  | 'inspected'
  | 'closed';

export type ClaimStatus =
  | 'not_filed'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'partially_approved'
  | 'recovered';

export type ExpenseCategory =
  | 'product_purchase'
  | 'packaging'
  | 'advertising'
  | 'warehouse'
  | 'labour'
  | 'shipping'
  | 'marketplace_charges'
  | 'return_charges'
  | 'software'
  | 'internet'
  | 'other_expenses';

export type MovementType =
  | 'opening_stock'
  | 'purchase_received'
  | 'delivered_sale'
  | 'stock_reserved'
  | 'stock_released'
  | 'customer_return_received'
  | 'rto_received'
  | 'damaged_stock'
  | 'missing_stock'
  | 'wrong_product_received'
  | 'stock_adjustment'
  | 'stock_write_off';

export type InventoryBucket = 'sellable' | 'damaged' | 'reserved' | 'missing' | 'wrong_item';

export interface BusinessProfile {
  id: string;
  business_name: string;
  owner_name: string;
  business_email: string;
  phone_number: string;
  business_address: string;
  state: string;
  state_code: string;
  gstin: string;
  financial_year_start_month: number;
  default_currency: string;
  allow_negative_stock: boolean;
  enable_stock_reservation: boolean;
  delhivery_api_token?: string;
  ship24_api_key?: string;
  ship24_webhook_secret?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Warehouse {
  id: string;
  owner_id: string;
  name: string;
  code: string;
  address: string;
  state: string;
  state_code: string;
  pincode: string;
  is_default: boolean;
  is_active: boolean;
}

export interface Marketplace {
  id: string;
  owner_id: string;
  name: string;
  slug: MarketplaceSlug;
  default_commission_pct: number;
  default_commission_fixed: number;
  default_forward_shipping: number;
  default_closing_fee: number;
  default_collection_fee: number;
  default_return_shipping_fee: number;
  default_rto_fee: number;
  default_other_charges: number;
  gst_on_fees_rate: number;
  is_active: boolean;
  notes: string;
}

export interface Product {
  id: string;
  owner_id: string;
  product_name: string;
  product_group: string;
  variant_label: string;
  sku: string;
  category: string;
  description: string;
  hsn_code: string;
  gst_rate: number;
  purchase_cost: number;
  default_packaging_cost?: number;
  selling_price: number;
  opening_stock: number;
  minimum_stock_alert: number;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
}

export interface InventorySummary {
  owner_id: string;
  product_id: string;
  product_name: string;
  sku: string;
  category: string;
  current_purchase_cost: number;
  selling_price: number;
  minimum_stock_alert: number;
  product_status: ProductStatus;
  sellable_qty: number;
  damaged_qty: number;
  reserved_qty: number;
  missing_qty: number;
  wrong_item_qty: number;
  available_qty: number;
  average_cost: number;
  sellable_value: number;
  damaged_value: number;
}

export interface InventoryMovement {
  id: string;
  owner_id: string;
  product_id: string;
  sku: string;
  warehouse_id: string;
  movement_type: MovementType;
  bucket: InventoryBucket;
  quantity_delta: number;
  unit_cost: number;
  total_cost: number;
  movement_date: string;
  reference_type: string;
  reference_id: string | null;
  reference_code: string;
  idempotency_key: string | null;
  reason: string;
  notes: string;
  created_at: string;
}

export interface StockPurchase {
  id: string;
  owner_id: string;
  purchase_number: string;
  supplier_name: string;
  invoice_number: string;
  purchase_date: string;
  warehouse_id: string;
  supplier_state_code: string;
  is_interstate: boolean;
  subtotal_taxable: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  payment_status: 'pending' | 'partial' | 'paid';
  receipt_status: 'ordered' | 'received' | 'cancelled';
  received_at: string | null;
  itc_eligible: boolean;
  notes: string;
  created_at: string;
}

export interface StockPurchaseItem {
  id: string;
  owner_id: string;
  purchase_id: string;
  product_id: string;
  sku: string;
  quantity: number;
  unit_cost: number;
  taxable_amount: number;
  gst_rate: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
}

export interface Order {
  id: string;
  owner_id: string;
  internal_order_number: string;
  marketplace_id: string;
  marketplace_name: string;
  marketplace_order_id: string;
  order_date: string;
  order_status: OrderStatus;
  customer_name: string;
  customer_reference: string;
  shipping_address?: string;
  shipping_city?: string;
  shipping_state: string;
  shipping_state_code: string;
  shipping_pincode: string;
  courier?: string;
  awb?: string;
  invoice_number?: string;
  payment_mode?: string;
  last_delivery_check_at?: string | null;
  next_reminder_date?: string | null;
  live_tracking_status?: string;
  live_tracking_milestone?: string;
  live_tracking_location?: string;
  live_tracking_courier?: string;
  live_tracking_updated_at?: string;
  live_tracking_scans?: Array<{
    status: string;
    detail: string;
    location: string;
    time: string;
  }>;
  is_interstate: boolean;
  warehouse_id: string;
  settlement_status: 'unsettled' | 'partially_settled' | 'settled';
  delivered_at: string | null;
  cancelled_at: string | null;
  order_notes: string;
  is_deleted: boolean;
  created_at: string;
}

export interface OrderItem {
  id: string;
  owner_id: string;
  order_id: string;
  product_id: string;
  sku: string;
  product_name: string;
  quantity: number;
  selling_price: number;
  discount: number;
  taxable_value: number;
  gst_rate: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  gst_amount: number;
  product_cost_snapshot: number;
  commission: number;
  forward_shipping_fee: number;
  closing_fee: number;
  collection_fee: number;
  other_marketplace_fees: number;
  gst_on_marketplace_fees: number;
  marketplace_fee_itc_eligible: boolean;
  other_direct_costs: number;
  settlement_amount: number;
}

export interface ReturnRecord {
  id: string;
  owner_id: string;
  return_number: string;
  order_id: string;
  marketplace_id: string;
  return_date: string;
  return_type: ReturnType;
  return_reason: string;
  return_shipping_fee: number;
  other_marketplace_charges: number;
  marketplace_fee_gst: number;
  physical_received_date: string | null;
  inspection_status: InspectionStatus;
  notes: string;
  created_at: string;
}

export interface ReturnItem {
  id: string;
  owner_id: string;
  return_id: string;
  order_item_id: string;
  product_id: string;
  sku: string;
  return_quantity: number;
  refund_amount: number;
  taxable_reversal: number;
  gst_reversal: number;
  product_cost_snapshot: number;
  product_condition: ProductCondition;
  wrong_item_description: string;
  inventory_processed: boolean;
  inspected_at: string | null;
}

export interface ReturnClaim {
  id: string;
  owner_id: string;
  return_id: string;
  return_item_id: string;
  marketplace_id: string;
  claim_reference: string;
  filed_date: string | null;
  claim_amount: number;
  approved_amount: number;
  actual_recovery_amount: number;
  recovery_date: string | null;
  claim_status: ClaimStatus;
  evidence_notes: string;
  created_at: string;
}

export interface Expense {
  id: string;
  owner_id: string;
  expense_number: string;
  expense_date: string;
  category: ExpenseCategory;
  description: string;
  marketplace_id: string | null;
  amount_before_gst: number;
  gst_rate: number;
  gst_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  itc_eligible: boolean;
  invoice_number: string;
  payment_status: 'draft' | 'pending' | 'paid' | 'cancelled';
  notes: string;
  created_at: string;
}

export interface Settlement {
  id: string;
  owner_id: string;
  settlement_number: string;
  marketplace_id: string;
  settlement_reference: string;
  settlement_date: string;
  gross_sales: number;
  refunds: number;
  commission: number;
  shipping_charges: number;
  other_fees: number;
  gst_on_fees: number;
  tds_amount: number;
  tcs_amount: number;
  other_deductions: number;
  net_payout: number;
  actual_bank_received: number;
  difference: number;
  notes: string;
  created_at: string;
}

export const INDIAN_STATES: { name: string; code: string }[] = [
  { name: 'Andaman and Nicobar Islands', code: '35' },
  { name: 'Andhra Pradesh', code: '37' },
  { name: 'Arunachal Pradesh', code: '12' },
  { name: 'Assam', code: '18' },
  { name: 'Bihar', code: '10' },
  { name: 'Chandigarh', code: '04' },
  { name: 'Chhattisgarh', code: '22' },
  { name: 'Dadra and Nagar Haveli and Daman and Diu', code: '26' },
  { name: 'Delhi', code: '07' },
  { name: 'Goa', code: '30' },
  { name: 'Gujarat', code: '24' },
  { name: 'Haryana', code: '06' },
  { name: 'Himachal Pradesh', code: '02' },
  { name: 'Jammu and Kashmir', code: '01' },
  { name: 'Jharkhand', code: '20' },
  { name: 'Karnataka', code: '29' },
  { name: 'Kerala', code: '32' },
  { name: 'Ladakh', code: '38' },
  { name: 'Lakshadweep', code: '31' },
  { name: 'Madhya Pradesh', code: '23' },
  { name: 'Maharashtra', code: '27' },
  { name: 'Manipur', code: '14' },
  { name: 'Meghalaya', code: '17' },
  { name: 'Mizoram', code: '15' },
  { name: 'Nagaland', code: '13' },
  { name: 'Odisha', code: '21' },
  { name: 'Puducherry', code: '34' },
  { name: 'Punjab', code: '03' },
  { name: 'Rajasthan', code: '08' },
  { name: 'Sikkim', code: '11' },
  { name: 'Tamil Nadu', code: '33' },
  { name: 'Telangana', code: '36' },
  { name: 'Tripura', code: '16' },
  { name: 'Uttar Pradesh', code: '09' },
  { name: 'Uttarakhand', code: '05' },
  { name: 'West Bengal', code: '19' },
];

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export const ORDER_STATUS_LABELS: Record<string, string> = {
  new: 'New',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  customer_returned: 'Customer Returned',
  rto: 'RTO',
  replacement: 'Replacement',
};

export const RETURN_TYPE_LABELS: Record<string, string> = {
  customer_return: 'Customer Return',
  rto: 'RTO',
  wrong_product_return: 'Wrong Product Return',
  empty_box_return: 'Empty Box Return',
  damaged_product_return: 'Damaged Product Return',
  missing_product: 'Missing Product',
  replacement: 'Replacement',
};

export const CONDITION_LABELS: Record<string, string> = {
  good_resellable: 'Good / Resellable',
  damaged: 'Damaged',
  wrong_product: 'Wrong Product',
  empty_box: 'Empty Box',
  missing: 'Missing',
  under_inspection: 'Under Inspection',
};

export const CLAIM_STATUS_LABELS: Record<string, string> = {
  not_filed: 'Not Filed',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  partially_approved: 'Partially Approved',
  recovered: 'Recovered',
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  product_purchase: 'Product Purchase',
  packaging: 'Packaging',
  advertising: 'Advertising',
  warehouse: 'Warehouse',
  labour: 'Labour',
  shipping: 'Shipping',
  marketplace_charges: 'Marketplace Charges',
  return_charges: 'Return Charges',
  software: 'Software',
  internet: 'Internet',
  other_expenses: 'Other Expenses',
};

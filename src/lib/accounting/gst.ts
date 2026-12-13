export interface GstSplit {
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  grossAmount: number;
}

export function round2(val: number): number {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Computes GST breakdown from a GST-inclusive gross amount (typical Indian marketplace selling price).
 */
export function splitGstFromInclusive(
  inclusiveAmount: number,
  gstRate: number,
  isInterstate: boolean
): GstSplit {
  const gross = Math.max(0, round2(inclusiveAmount));
  const rate = Math.max(0, Number(gstRate || 0));
  if (rate === 0 || gross === 0) {
    return {
      taxableValue: gross,
      gstRate: rate,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalGst: 0,
      grossAmount: gross,
    };
  }

  const taxableValue = round2((gross * 100) / (100 + rate));
  const totalGst = round2(gross - taxableValue);

  if (isInterstate) {
    return {
      taxableValue,
      gstRate: rate,
      cgst: 0,
      sgst: 0,
      igst: totalGst,
      totalGst,
      grossAmount: gross,
    };
  }

  const cgst = round2(totalGst / 2);
  const sgst = round2(totalGst - cgst);
  return {
    taxableValue,
    gstRate: rate,
    cgst,
    sgst,
    igst: 0,
    totalGst,
    grossAmount: gross,
  };
}

/**
 * Computes GST breakdown from a taxable base amount (typical B2B purchase invoice / expense before GST).
 */
export function computeGstFromTaxable(
  taxableAmount: number,
  gstRate: number,
  isInterstate: boolean
): GstSplit {
  const taxable = Math.max(0, round2(taxableAmount));
  const rate = Math.max(0, Number(gstRate || 0));
  const totalGst = round2((taxable * rate) / 100);

  if (isInterstate) {
    return {
      taxableValue: taxable,
      gstRate: rate,
      cgst: 0,
      sgst: 0,
      igst: totalGst,
      totalGst,
      grossAmount: round2(taxable + totalGst),
    };
  }

  const cgst = round2(totalGst / 2);
  const sgst = round2(totalGst - cgst);
  return {
    taxableValue: taxable,
    gstRate: rate,
    cgst,
    sgst,
    igst: 0,
    totalGst,
    grossAmount: round2(taxable + totalGst),
  };
}

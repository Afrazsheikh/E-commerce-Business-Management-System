'use client';

import Papa from 'papaparse';
import ExcelJS from 'exceljs';

export async function parseSpreadsheetRowsInBrowser(
  file: File
): Promise<Record<string, unknown>[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    return parsed.data || [];
  }

  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];

    const headers: string[] = [];
    const rows: Record<string, unknown>[] = [];

    worksheet.eachRow((row, rowNumber) => {
      const values = row.values as unknown[];
      if (rowNumber === 1) {
        for (let c = 1; c < values.length; c++) {
          headers[c] = String(values[c] ?? `Column${c}`).trim();
        }
        return;
      }

      const obj: Record<string, unknown> = {};
      let hasAnyValue = false;
      for (let c = 1; c < values.length; c++) {
        const key = headers[c] || `Column${c}`;
        const rawCell = values[c];
        const cellText =
          rawCell && typeof rawCell === 'object' && 'text' in rawCell
            ? String((rawCell as { text?: unknown }).text ?? '')
            : rawCell && typeof rawCell === 'object' && 'result' in rawCell
              ? String((rawCell as { result?: unknown }).result ?? '')
              : String(rawCell ?? '');
        if (cellText.trim()) hasAnyValue = true;
        obj[key] = cellText.trim();
      }
      if (hasAnyValue) rows.push(obj);
    });

    return rows;
  }

  throw new Error('Please upload a .csv or .xlsx report file.');
}

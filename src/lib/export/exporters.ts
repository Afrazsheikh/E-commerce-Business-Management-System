'use client';

import Papa from 'papaparse';
import ExcelJS from 'exceljs';

export interface ExportColumn<T> {
  header: string;
  key: keyof T | ((row: T) => string | number);
  width?: number;
}

function resolveRow<T>(row: T, col: ExportColumn<T>): string | number {
  if (typeof col.key === 'function') {
    return col.key(row);
  }
  const val = row[col.key];
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'string') return val;
  return String(val);
}

export function exportToCsv<T>(
  filename: string,
  rows: T[],
  columns: ExportColumn<T>[]
): void {
  const data = rows.map((row) => {
    const obj: Record<string, string | number> = {};
    for (const col of columns) {
      obj[col.header] = resolveRow(row, col);
    }
    return obj;
  });

  const csv = Papa.unparse(data);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export async function exportToExcel<T>(
  filename: string,
  sheetName: string,
  rows: T[],
  columns: ExportColumn<T>[]
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SellerLedger India';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.header,
    width: col.width || Math.max(col.header.length + 4, 16),
  }));

  // Style header row
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };

  for (const row of rows) {
    const record: Record<string, string | number> = {};
    for (const col of columns) {
      record[col.header] = resolveRow(row, col);
    }
    sheet.addRow(record);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

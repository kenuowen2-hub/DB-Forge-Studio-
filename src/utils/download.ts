import * as XLSX from 'xlsx';
import { buildDataDictionaryRows } from '../compilers/ormCompiler';
import type { CanonicalSchema, DatabaseProject } from '../types/schema';

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadExcelDictionary(schema: CanonicalSchema, projectName: string) {
  const { tablesSheet, columnsSheet, relationshipsSheet } = buildDataDictionaryRows(schema);
  const wb = XLSX.utils.book_new();
  const wsTables = XLSX.utils.json_to_sheet(tablesSheet);
  const wsColumns = XLSX.utils.json_to_sheet(columnsSheet);
  const wsRels = XLSX.utils.json_to_sheet(
    relationshipsSheet.length > 0
      ? relationshipsSheet
      : [{ Constraint: 'No foreign keys defined' }]
  );

  wsTables['!cols'] = [{ wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 20 }, { wch: 44 }];
  wsColumns['!cols'] = [
    { wch: 18 },
    { wch: 20 },
    { wch: 16 },
    { wch: 12 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 18 },
    { wch: 24 },
    { wch: 20 },
    { wch: 30 },
  ];
  wsRels['!cols'] = [
    { wch: 28 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
  ];

  XLSX.utils.book_append_sheet(wb, wsTables, 'Tables');
  XLSX.utils.book_append_sheet(wb, wsColumns, 'Columns');
  XLSX.utils.book_append_sheet(wb, wsRels, 'Relationships');

  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';
  XLSX.writeFile(wb, `${safeName}_data_dictionary.xlsx`);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function isValidProjectFile(data: unknown): data is DatabaseProject {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<DatabaseProject>;
  return (
    typeof obj.name === 'string' &&
    typeof obj.dialect === 'string' &&
    Boolean(obj.schema) &&
    Array.isArray(obj.schema?.tables) &&
    Array.isArray(obj.schema?.foreignKeys)
  );
}

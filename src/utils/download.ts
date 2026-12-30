import * as XLSX from 'xlsx';
import { buildDataDictionaryRows } from '../compilers/ormCompiler';
import type { CanonicalSchema, DatabaseProject, RowRecord } from '../types/schema';
import { escapeHtml, neutralizeFormulaCell } from './securityHelpers';

function sanitizeSheetObject<T extends Record<string, unknown>>(rows: T[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = typeof v === 'string' ? neutralizeFormulaCell(v) : v;
    }
    return out;
  });
}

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
  const wsTables = XLSX.utils.json_to_sheet(sanitizeSheetObject(tablesSheet));
  const wsColumns = XLSX.utils.json_to_sheet(sanitizeSheetObject(columnsSheet));
  const wsRels = XLSX.utils.json_to_sheet(
    relationshipsSheet.length > 0
      ? sanitizeSheetObject(relationshipsSheet)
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

export function downloadExcelRows(
  sheetName: string,
  headers: string[],
  rows: RowRecord[],
  filename: string
) {
  const wb = XLSX.utils.book_new();
  const data: (string | number | boolean | null)[][] = [
    headers.map((h) => neutralizeFormulaCell(h)),
    ...rows.map((row) =>
      headers.map((h) => {
        const val = row[h];
        if (val === null || val === undefined) return '';
        if (typeof val === 'string') return neutralizeFormulaCell(val);
        return val;
      })
    ),
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = headers.map((h) => ({ wch: Math.min(40, Math.max(12, h.length + 6)) }));
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Data';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function downloadPrintableTablePdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: RowRecord[]
): boolean {
  try {
    const thead = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
    const tbody = rows
      .map(
        (row) =>
          `<tr>${headers
            .map((h) => `<td>${row[h] === null || row[h] === undefined ? '<em>NULL</em>' : escapeHtml(row[h])}</td>`)
            .join('')}</tr>`
      )
      .join('\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; font-size: 11px; }
  h1 { margin: 0 0 4px; font-size: 18px; }
  p { margin: 0 0 14px; color: #475569; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: top; word-break: break-word; }
  th { background: #f1f5f9; font-weight: 600; }
  tr:nth-child(even) td { background: #f8fafc; }
  em { color: #94a3b8; }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(subtitle)}</p>
  <table>
    <thead><tr>${thead}</tr></thead>
    <tbody>${tbody || `<tr><td colspan="${Math.max(1, headers.length)}">No rows</td></tr>`}</tbody>
  </table>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return false;
    }
    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1000);
      }
    }, 150);
    return true;
  } catch {
    return false;
  }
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

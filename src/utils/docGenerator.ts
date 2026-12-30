import type { DatabaseProject } from '../types/schema';
import { escapeHtml } from './securityHelpers';

export function compileMarkdownDocs(project: DatabaseProject): string {
  const { schema } = project;
  const tableNameById = new Map(schema.tables.map((t) => [t.id, t.name]));
  const totalCols = schema.tables.reduce((s, t) => s + t.columns.length, 0);
  const totalRows = Object.values(project.sampleRows || {}).reduce((s, r) => s + r.length, 0);

  const lines: string[] = [
    `# ${project.name} — Database Documentation`,
    ``,
    `- **Dialect:** \`${project.dialect.toUpperCase()}\``,
    `- **Last Updated:** ${new Date(project.updatedAt).toISOString()}`,
    `- **Summary:** ${schema.tables.length} tables · ${totalCols} columns · ${schema.foreignKeys.length} relationships · ${schema.views.length} views · ${schema.enums.length} enums · ${totalRows} sample rows`,
    ``,
  ];

  if (project.description) {
    lines.push(project.description, ``);
  }

  lines.push(`## Tables`, ``);
  if (schema.tables.length === 0) {
    lines.push(`_No tables defined._`, ``);
  } else {
    for (const t of schema.tables) {
      lines.push(`### \`${t.name}\``);
      if (t.comment) lines.push(t.comment);
      lines.push(``);
      lines.push(`| Column | Type | Key | Nullable | Default | Constraints / Notes |`);
      lines.push(`| --- | --- | --- | --- | --- | --- |`);
      for (const c of t.columns) {
        const typeStr = c.length ? `${c.type}(${c.length})` : c.type;
        const keyFlags = [c.primaryKey ? 'PK' : '', c.unique && !c.primaryKey ? 'UQ' : '']
          .filter(Boolean)
          .join(', ');
        const notes = [
          c.autoIncrement ? 'AUTO_INCREMENT' : '',
          c.enumName ? `enum: ${c.enumName}` : '',
          c.checkConstraint ? `CHECK (${c.checkConstraint})` : '',
          c.comment || '',
        ]
          .filter(Boolean)
          .join(' · ');
        lines.push(
          `| \`${c.name}\` | \`${typeStr}\` | ${keyFlags || '—'} | ${c.notNull ? 'NO' : 'YES'} | ${c.defaultValue ? `\`${c.defaultValue}\`` : '—'} | ${notes || '—'} |`
        );
      }
      lines.push(``);
      if (t.indexes.length > 0) {
        lines.push(`**Indexes:**`);
        for (const idx of t.indexes) {
          lines.push(
            `- \`${idx.name}\` (${idx.columns.join(', ')})${idx.unique ? ' · UNIQUE' : ''}${idx.type ? ` · ${idx.type}` : ''}${idx.whereClause ? ` · WHERE ${idx.whereClause}` : ''}`
          );
        }
        lines.push(``);
      }
      if (t.checks.length > 0) {
        lines.push(`**Check Constraints:**`);
        for (const chk of t.checks) {
          lines.push(`- \`${chk.name}\`: \`${chk.expression}\``);
        }
        lines.push(``);
      }
    }
  }

  lines.push(`## Relationships`, ``);
  if (schema.foreignKeys.length === 0) {
    lines.push(`_No foreign key relationships defined._`, ``);
  } else {
    lines.push(`| Constraint | From | To | Cardinality | On Delete | On Update |`);
    lines.push(`| --- | --- | --- | --- | --- | --- |`);
    for (const fk of schema.foreignKeys) {
      const src = tableNameById.get(fk.sourceTableId) ?? fk.sourceTableId;
      const tgt = tableNameById.get(fk.targetTableId) ?? fk.targetTableId;
      lines.push(
        `| \`${fk.name}\` | \`${src}.${fk.sourceColumn}\` | \`${tgt}.${fk.targetColumn}\` | ${fk.cardinality} | ${fk.onDelete} | ${fk.onUpdate} |`
      );
    }
    lines.push(``);
  }

  if (schema.views.length > 0) {
    lines.push(`## SQL Views`, ``);
    for (const v of schema.views) {
      lines.push(`### \`${v.name}\``);
      if (v.comment) lines.push(v.comment);
      lines.push('', '```sql', v.query, '```', '');
    }
  }

  if (schema.enums.length > 0) {
    lines.push(`## Enum Types`, ``);
    for (const en of schema.enums) {
      lines.push(`- **\`${en.name}\`**: ${en.values.map((v) => `\`${v}\``).join(', ')}`);
    }
    lines.push(``);
  }

  return lines.join('\n');
}

export function compileHtmlDocs(project: DatabaseProject): string {
  const { schema } = project;
  const tableNameById = new Map(schema.tables.map((t) => [t.id, t.name]));
  const totalCols = schema.tables.reduce((s, t) => s + t.columns.length, 0);

  const tablesHtml = schema.tables
    .map((t) => {
      const rows = t.columns
        .map((c) => {
          const typeStr = c.length ? `${c.type}(${c.length})` : c.type;
          const flags = [c.primaryKey ? 'PK' : '', c.unique && !c.primaryKey ? 'UQ' : '', c.autoIncrement ? 'AI' : '']
            .filter(Boolean)
            .join(' ');
          return `<tr>
            <td><code>${escapeHtml(c.name)}</code></td>
            <td><code>${escapeHtml(typeStr)}</code></td>
            <td>${escapeHtml(flags || '—')}</td>
            <td>${c.notNull ? 'NO' : 'YES'}</td>
            <td>${c.defaultValue ? `<code>${escapeHtml(c.defaultValue)}</code>` : '—'}</td>
            <td>${escapeHtml(c.comment || (c.enumName ? `enum: ${c.enumName}` : c.checkConstraint || '—'))}</td>
          </tr>`;
        })
        .join('\n');

      const idxHtml =
        t.indexes.length > 0
          ? `<p class="meta"><strong>Indexes:</strong> ${t.indexes
              .map((i) => `<code>${escapeHtml(i.name)} (${escapeHtml(i.columns.join(', '))})</code>`)
              .join(', ')}</p>`
          : '';

      return `<section class="card">
        <h3>${escapeHtml(t.name)}</h3>
        ${t.comment ? `<p class="desc">${escapeHtml(t.comment)}</p>` : ''}
        <table>
          <thead><tr><th>Column</th><th>Type</th><th>Key</th><th>Nullable</th><th>Default</th><th>Notes</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${idxHtml}
      </section>`;
    })
    .join('\n');

  const relsHtml =
    schema.foreignKeys.length > 0
      ? `<table>
          <thead><tr><th>Constraint</th><th>From</th><th>To</th><th>Cardinality</th><th>On Delete</th><th>On Update</th></tr></thead>
          <tbody>${schema.foreignKeys
            .map((fk) => {
              const src = tableNameById.get(fk.sourceTableId) ?? fk.sourceTableId;
              const tgt = tableNameById.get(fk.targetTableId) ?? fk.targetTableId;
              return `<tr>
                <td><code>${escapeHtml(fk.name)}</code></td>
                <td><code>${escapeHtml(src)}.${escapeHtml(fk.sourceColumn)}</code></td>
                <td><code>${escapeHtml(tgt)}.${escapeHtml(fk.targetColumn)}</code></td>
                <td>${escapeHtml(fk.cardinality)}</td>
                <td>${escapeHtml(fk.onDelete)}</td>
                <td>${escapeHtml(fk.onUpdate)}</td>
              </tr>`;
            })
            .join('\n')}</tbody>
        </table>`
      : '<p class="desc">No foreign key relationships defined.</p>';

  const viewsHtml =
    schema.views.length > 0
      ? `<h2>SQL Views</h2>` +
        schema.views
          .map(
            (v) => `<section class="card">
              <h3>${escapeHtml(v.name)}</h3>
              ${v.comment ? `<p class="desc">${escapeHtml(v.comment)}</p>` : ''}
              <pre><code>${escapeHtml(v.query)}</code></pre>
            </section>`
          )
          .join('\n')
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(project.name)} — Database Documentation</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #fff; margin: 32px auto; max-width: 980px; padding: 0 20px; line-height: 1.5; }
  h1 { margin: 0 0 4px; font-size: 26px; }
  h2 { margin-top: 28px; border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; font-size: 18px; }
  h3 { margin: 0 0 6px; font-size: 15px; font-family: ui-monospace, monospace; color: #1d4ed8; }
  .subtitle { color: #475569; font-size: 13px; margin-bottom: 20px; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; margin-bottom: 14px; page-break-inside: avoid; }
  .desc { color: #475569; font-size: 13px; margin: 0 0 8px; }
  .meta { color: #334155; font-size: 12px; margin: 8px 0 0; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }
  pre { background: #0f172a; color: #e2e8f0; padding: 12px; border-radius: 6px; overflow-x: auto; }
  pre code { background: none; color: inherit; padding: 0; }
  @media print { body { margin: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:16px;text-align:right;">
    <button onclick="window.print()" style="padding:6px 12px;background:#2563eb;color:#fff;border:none;border-radius:6px;cursor:pointer;">Print / Save as PDF</button>
  </div>
  <h1>${escapeHtml(project.name)}</h1>
  <div class="subtitle">Dialect: <strong>${escapeHtml(project.dialect.toUpperCase())}</strong> · ${schema.tables.length} tables · ${totalCols} columns · ${schema.foreignKeys.length} relationships · ${schema.views.length} views</div>
  ${project.description ? `<p class="desc">${escapeHtml(project.description)}</p>` : ''}
  <h2>Tables</h2>
  ${tablesHtml}
  <h2>Relationships</h2>
  ${relsHtml}
  ${viewsHtml}
</body>
</html>`;
}

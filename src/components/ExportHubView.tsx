import React, { useMemo, useState } from 'react';
import { Copy, Download, FileSpreadsheet, PackageOpen } from 'lucide-react';
import { compileSchemaDDL } from '../compilers/sqlCompiler';
import {
  compileDBML,
  compileDataDictionaryCSV,
  compileDjango,
  compileDrizzle,
  compileEnvConfig,
  compileOpenAPI,
  compilePrisma,
  compileSQLAlchemy,
  compileSequelize,
  compileTypeORM,
} from '../compilers/ormCompiler';
import type { DatabaseProject, SqlDialect } from '../types/schema';
import { copyToClipboard, downloadExcelDictionary, downloadTextFile } from '../utils/download';
import { compileHtmlDocs, compileMarkdownDocs } from '../utils/docGenerator';
import { SqlHighlight } from './SqlHighlight';

type ExportFormatId =
  | 'sql'
  | 'prisma'
  | 'drizzle'
  | 'typeorm'
  | 'sequelize'
  | 'sqlalchemy'
  | 'django'
  | 'dbml'
  | 'openapi'
  | 'csv'
  | 'markdown'
  | 'html-docs'
  | 'env';

const EXPORT_GROUPS: {
  group: string;
  items: { id: ExportFormatId; label: string; ext: string; lang: 'sql' | 'code' | 'json' }[];
}[] = [
  {
    group: 'Database & Diagram',
    items: [
      { id: 'sql', label: 'SQL DDL Script', ext: '.sql', lang: 'sql' },
      { id: 'dbml', label: 'DBML (dbdiagram.io)', ext: '.dbml', lang: 'code' },
    ],
  },
  {
    group: 'ORM Models',
    items: [
      { id: 'prisma', label: 'Prisma Schema', ext: '.prisma', lang: 'code' },
      { id: 'drizzle', label: 'Drizzle ORM', ext: '.ts', lang: 'code' },
      { id: 'typeorm', label: 'TypeORM Entities', ext: '.ts', lang: 'code' },
      { id: 'sequelize', label: 'Sequelize Models', ext: '.ts', lang: 'code' },
      { id: 'sqlalchemy', label: 'SQLAlchemy (Python)', ext: '.py', lang: 'code' },
      { id: 'django', label: 'Django Models', ext: '.py', lang: 'code' },
    ],
  },
  {
    group: 'API, Docs & Config',
    items: [
      { id: 'markdown', label: 'Markdown Documentation', ext: '.md', lang: 'code' },
      { id: 'html-docs', label: 'HTML / Print-to-PDF Docs', ext: '.html', lang: 'code' },
      { id: 'csv', label: 'Data Dictionary (CSV / XLSX)', ext: '.csv', lang: 'code' },
      { id: 'openapi', label: 'OpenAPI 3.0 Spec', ext: '.json', lang: 'json' },
      { id: 'env', label: '.env Connection Strings', ext: '.env', lang: 'code' },
    ],
  },
];

interface ExportHubViewProps {
  project: DatabaseProject;
  onDialectChange: (d: SqlDialect) => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ExportHubView: React.FC<ExportHubViewProps> = ({
  project,
  onNotify,
}) => {
  const [format, setFormat] = useState<ExportFormatId>('prisma');
  const [includeSeeds, setIncludeSeeds] = useState(true);

  const output = useMemo(() => {
    switch (format) {
      case 'sql':
        return compileSchemaDDL(project.schema, project.dialect, {
          includeSeeds,
          sampleRows: project.sampleRows,
        });
      case 'prisma':
        return compilePrisma(project.schema, project.dialect);
      case 'drizzle':
        return compileDrizzle(project.schema, project.dialect);
      case 'typeorm':
        return compileTypeORM(project.schema);
      case 'sequelize':
        return compileSequelize(project.schema);
      case 'sqlalchemy':
        return compileSQLAlchemy(project.schema);
      case 'django':
        return compileDjango(project.schema);
      case 'dbml':
        return compileDBML(project.schema);
      case 'openapi':
        return compileOpenAPI(project.schema, project.name);
      case 'csv':
        return compileDataDictionaryCSV(project.schema);
      case 'markdown':
        return compileMarkdownDocs(project);
      case 'html-docs':
        return compileHtmlDocs(project);
      case 'env':
        return compileEnvConfig(project.dialect, project.name, project.connections[0]);
    }
  }, [format, project, includeSeeds]);

  const activeMeta = EXPORT_GROUPS.flatMap((g) => g.items).find((i) => i.id === format)!;
  const safeBase = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';

  const handleDownload = () => {
    const filename =
      format === 'prisma'
        ? 'schema.prisma'
        : format === 'django'
          ? 'models.py'
          : format === 'openapi'
            ? `${safeBase}_openapi.json`
            : format === 'env'
              ? '.env.example'
              : `${safeBase}_${format}${activeMeta.ext}`;
    downloadTextFile(
      filename,
      output,
      format === 'openapi'
        ? 'application/json'
        : format === 'csv'
          ? 'text/csv'
          : format === 'html-docs'
            ? 'text/html'
            : format === 'markdown'
              ? 'text/markdown'
              : 'text/plain'
    );
    onNotify(`Downloaded ${filename}`, 'success');
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-w-0 min-h-0 overflow-hidden bg-[#0B0E14]">
      {/* Format picker rail */}
      <aside className="w-full md:w-[248px] max-h-48 md:max-h-none shrink-0 border-b md:border-b-0 md:border-r border-[#252C3D] bg-[#11151E] p-3 overflow-y-auto flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#E6EAF2]">
          <PackageOpen className="w-4 h-4 text-[#60A5FA]" />
          <span>Export & Compatibility</span>
        </div>

        {EXPORT_GROUPS.map((grp) => (
          <div key={grp.group} className="flex flex-col gap-0.5">
            <div className="text-[10.5px] font-semibold text-[#68758E] px-2 mb-0.5">
              {grp.group}
            </div>
            {grp.items.map((item) => {
              const active = item.id === format;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFormat(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs transition-colors ${
                    active
                      ? 'bg-[#3B82F6]/15 text-[#E6EAF2] border border-[#3B82F6]/30'
                      : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] border border-transparent'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="font-mono text-[10px] text-[#68758E] shrink-0">
                    {item.ext}
                  </span>
                </button>
              );
            })}
          </div>
        ))}

        {/* Direct Excel .xlsx download */}
        <div className="mt-auto pt-2.5 border-t border-[#252C3D]">
          <button
            type="button"
            onClick={() => {
              downloadExcelDictionary(project.schema, project.name);
              onNotify('Downloaded Excel Data Dictionary (.xlsx)', 'success');
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#E6EAF2] bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 rounded transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#10B981]" />
            Download Excel (.xlsx)
          </button>
        </div>
      </aside>

      {/* Live preview pane */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="min-h-12 px-4 py-2 bg-[#11151E] border-b border-[#252C3D] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h1 className="text-xs font-semibold text-[#E6EAF2] truncate">
              {activeMeta.label}
            </h1>
            <p className="text-[10.5px] font-mono text-[#68758E]">
              {project.schema.tables.length} tables · {project.schema.foreignKeys.length} relationships · {project.dialect}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {format === 'sql' && (
              <label className="flex items-center gap-1.5 text-[11px] text-[#94A0B8] cursor-pointer mr-1 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeSeeds}
                  onChange={(e) => setIncludeSeeds(e.target.checked)}
                  className="accent-[#3B82F6]"
                />
                Include seed INSERTs
              </label>
            )}

            <button
              type="button"
              onClick={async () => {
                const ok = await copyToClipboard(output);
                onNotify(ok ? 'Copied to clipboard' : 'Copy failed', ok ? 'success' : 'error');
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download {activeMeta.ext}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#0D1118] p-4">
          <SqlHighlight code={output} language={activeMeta.lang} />
        </div>
      </div>
    </div>
  );
};

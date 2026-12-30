import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Copy,
  Play,
  Sparkles,
  TerminalSquare,
  Network,
  Shield,
  LayoutDashboard,
  Layers,
} from 'lucide-react';
import type { WorkspaceTab } from '../types/schema';
import { copyToClipboard } from '../utils/download';
import { SqlHighlight } from './SqlHighlight';

interface TrainingLesson {
  id: number;
  title: string;
  duration: string;
  icon: React.FC<{ className?: string }>;
  summary: string;
  steps: { heading: string; detail: string }[];
  exampleTitle: string;
  exampleSql: string;
  tryTab: WorkspaceTab;
  tryLabel: string;
  tips: string[];
}

const LESSONS: TrainingLesson[] = [
  {
    id: 1,
    title: 'Lesson 1 — Introduction to DBForge Studio',
    duration: '3 min',
    icon: BookOpen,
    summary:
      'Learn what DBForge Studio does, how browser preview mode differs from the desktop Electron app, and how your project files are stored safely.',
    steps: [
      {
        heading: 'Understand the Core Architecture',
        detail:
          'DBForge Studio stores a single canonical schema (tables, columns, foreign keys, indexes, views, enums, and groups) and compiles it into PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, or Oracle DDL on the fly.',
      },
      {
        heading: 'Browser Preview vs. Desktop Live Mode',
        detail:
          'In the browser, SQL queries and connection tests run safely against your in-memory sample dataset. When built with the bundled Electron shell, native drivers connect to live PostgreSQL, MySQL, MariaDB, SQL Server, and SQLite databases.',
      },
      {
        heading: 'Multi-Project Workspace & Safe Storage',
        detail:
          'Click the project name dropdown in the top bar to switch between projects or start from a template. Saved project files (.dbbuilder.json) and automatic backups strip connection passwords by default.',
      },
    ],
    exampleTitle: 'Inspect your active schema with SQL',
    exampleSql: `SELECT id, full_name, email, role, is_active\nFROM users\nORDER BY id ASC\nLIMIT 10;`,
    tryTab: 'sql',
    tryLabel: 'Try in SQL Editor',
    tips: [
      'Press Ctrl+K anywhere to open the global Command Palette and jump to any table, query, or tool.',
      'Use Undo (Ctrl+Z) and Redo (Ctrl+Y) freely while designing schemas.',
    ],
  },
  {
    id: 2,
    title: 'Lesson 2 — Dashboard & Workspace Navigation',
    duration: '4 min',
    icon: LayoutDashboard,
    summary:
      'Master the Overview Dashboard, left navigation sidebar, light/dark theme toggle, responsive mobile drawer, and bottom diagnostics drawer.',
    steps: [
      {
        heading: 'Check Workspace Health in Overview',
        detail:
          'The Overview tab displays your live Schema Health Score (0–100), table/row counts, connection security warnings, recent console activity, and rolling automatic backups.',
      },
      {
        heading: 'Use Quick Search in the Left Sidebar',
        detail:
          'Press "/" (outside an input) to jump straight to the schema explorer filter and search across tables, columns, views, and enums.',
      },
      {
        heading: 'Monitor Live DDL, Logs & Validation',
        detail:
          'Expand the bottom drawer to inspect live generated SQL DDL, filter Console logs (All, Errors, Warnings, Info), export logs as JSON, or jump directly to schema validation findings.',
      },
      {
        heading: 'Switch Themes Anytime',
        detail:
          'Click the Sun/Moon toggle in the top toolbar to switch the entire IDE between Dark and Light mode. The ERD canvas also includes its own independent theme switcher (Midnight Dark, Blueprint Grid, Cyber Neon, Paper Light).',
      },
    ],
    exampleTitle: 'Check active customer balances via view',
    exampleSql: `SELECT c.full_name, COUNT(a.id) AS accounts, SUM(a.balance) AS total_balance\nFROM customers c\nLEFT JOIN accounts a ON a.customer_id = c.id\nGROUP BY c.full_name\nORDER BY total_balance DESC;`,
    tryTab: 'overview',
    tryLabel: 'Open Overview Dashboard',
    tips: [
      'On narrow screens or mobile, tap the menu button in the top-left corner to open or dismiss the navigation drawer.',
      'Export the Console log as JSON whenever sharing diagnostics with your team.',
    ],
  },
  {
    id: 3,
    title: 'Lesson 3 — Database & Schema Management',
    duration: '6 min',
    icon: Network,
    summary:
      'Create and modify tables, columns, foreign keys, views, enums, check constraints, and composite indexes visually on the ERD canvas.',
    steps: [
      {
        heading: 'Design Tables & Relationships Visually',
        detail:
          'Use the Schema Designer to drag tables, organize domain frames (Groups), zoom smoothly using the corner minimap, and inspect/edit any table, column, view, or enum in the Right Inspector.',
      },
      {
        heading: 'Build Multi-Column Composite Indexes',
        detail:
          'Open the Composite Index Wizard from a table card or Ctrl+K to order columns following the ESR rule (Equality, Sort, Range), configure ASC/DESC directions, and optionally add a WHERE partial index clause.',
      },
      {
        heading: 'Import Existing SQL DDL',
        detail:
          'Click "Import SQL" in the top bar to reverse-engineer existing CREATE TABLE statements directly into visual ERD nodes with merge or replace options.',
      },
      {
        heading: 'Export High-Resolution Diagrams',
        detail:
          'Click the Export image button in the ERD toolbar to download crisp SVG or high-DPI PNG diagrams matching your selected canvas theme.',
      },
    ],
    exampleTitle: 'Reverse-engineer a sample table using Import SQL',
    exampleSql: `CREATE TABLE invoices (\n  id BIGINT PRIMARY KEY,\n  customer_id UUID NOT NULL,\n  total_amount DECIMAL(14,2) NOT NULL,\n  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',\n  issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP\n);`,
    tryTab: 'schema',
    tryLabel: 'Open Schema Designer',
    tips: [
      'Every table should define a Primary Key and an index on each foreign key column to avoid full table scans.',
      'Use Schema Groups to visually cluster Auth, Billing, and Audit tables when schemas grow beyond 10 tables.',
    ],
  },
  {
    id: 4,
    title: 'Lesson 4 — SQL Query Management & Safety',
    duration: '5 min',
    icon: TerminalSquare,
    summary:
      'Write faster SQL with syntax highlighting, autocomplete, formatting, saved queries, automatic execution history, and destructive statement guards.',
    steps: [
      {
        heading: 'Use Autocomplete & Formatting',
        detail:
          'Type table or column prefixes inside the SQL Editor and press Tab to accept autocomplete suggestions. Click "Format" to normalize indentation and keywords cleanly.',
      },
      {
        heading: 'Save Reusable Queries & Browse History',
        detail:
          'Click "Save" to bookmark a query into a searchable folder inside your project. Every query you run is automatically logged under the "History" tab with execution status, duration, and row count.',
      },
      {
        heading: 'Destructive Query Confirmation Guard',
        detail:
          'Statements containing DROP, TRUNCATE, ALTER TABLE ... DROP, or DELETE/UPDATE without a WHERE clause trigger a confirmation modal showing exactly why the query is risky.',
      },
      {
        heading: 'Export Results Safely',
        detail:
          'Query results can be downloaded as formula-safe CSV, Excel (.xlsx), JSON, or printable PDF directly from the results header bar.',
      },
    ],
    exampleTitle: 'Aggregation query with JOIN and filter',
    exampleSql: `SELECT a.account_number, a.currency, COUNT(t.id) AS txn_count, SUM(t.amount) AS total_volume\nFROM accounts a\nLEFT JOIN transactions t ON t.account_id = a.id\nWHERE a.status = 'ACTIVE'\nGROUP BY a.account_number, a.currency\nORDER BY total_volume DESC;`,
    tryTab: 'sql',
    tryLabel: 'Try in SQL Editor',
    tips: [
      'Press Ctrl+Enter in the SQL Editor to execute immediately.',
      'Switch your workspace role to "Analyst (Read-Only)" in Overview to prevent accidental writes during reporting.',
    ],
  },
  {
    id: 5,
    title: 'Lesson 5 — Advanced Tools, Backups & Governance',
    duration: '6 min',
    icon: Layers,
    summary:
      'Populate realistic mock data, compare schema snapshots with rollback migrations, manage automatic backups, enforce role policies, and export full documentation.',
    steps: [
      {
        heading: 'Populate Data Grid with Faker.js & Imports',
        detail:
          'In the Data Grid, double-click any cell to stage inline SQL edits, import CSV/JSON rows, or click "Mock Data" to generate constraint-aware realistic records that respect Foreign Keys.',
      },
      {
        heading: 'Compare Snapshots & Restore Baselines',
        detail:
          'Open Diff & Migrations to save baseline snapshots, review visual schema diffs, export UP/DOWN SQL scripts, or click "Restore Baseline" (automatically saves a pre-restore backup first).',
      },
      {
        heading: 'Automatic Backups & Recovery Points',
        detail:
          'DBForge Studio retains up to 10 rolling local backup points stripped of connection passwords. Restore or download any backup JSON from the Overview Dashboard.',
      },
      {
        heading: 'Role Policies, GRANT Scripts & Documentation',
        detail:
          'Choose Admin, Editor, Analyst (Read-Only), or Viewer in Overview to enforce workspace safety guardrails, generate least-privilege SQL GRANT/REVOKE scripts, and export Markdown or printable HTML/PDF documentation in Export Hub.',
      },
    ],
    exampleTitle: 'Least-privilege read-only role check',
    exampleSql: `-- Generated example for PostgreSQL\nCREATE ROLE reporting_ro NOLOGIN;\nGRANT CONNECT ON DATABASE core_ledger TO reporting_ro;\nGRANT USAGE ON SCHEMA public TO reporting_ro;\nGRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting_ro;`,
    tryTab: 'grid',
    tryLabel: 'Open Data Grid',
    tips: [
      'Exported CSV and Excel files neutralize formula-injection prefixes (=, +, -, @) automatically.',
      'Use Export Hub → HTML / Print-to-PDF Docs to produce stakeholder-ready schema documentation.',
    ],
  },
  {
    id: 6,
    title: 'Lesson 6 — AI-Powered Architect & Audits',
    duration: '5 min',
    icon: Sparkles,
    summary:
      'Accelerate design and reliability with the AI Architect, deterministic Performance Audit, Database Crash & Stress Test, and slide-over Copilot.',
    steps: [
      {
        heading: 'Run the Performance Audit',
        detail:
          'Open AI Architect → Perf Audit to scan every table for missing primary keys, unindexed foreign keys, missing lookup/temporal/GIN indexes, and redundant prefix indexes—with one-click safe patch application.',
      },
      {
        heading: 'Run the Database Crash & Stress Test',
        detail:
          'Use the Crash Test mode to validate DDL compilation, foreign key integrity, view syntax, and SQL query safety before deploying your schema.',
      },
      {
        heading: 'Use the Persistent AI Copilot Drawer',
        detail:
          'Press Ctrl+Shift+A to open the slide-over Copilot for multi-turn SQL generation, query fixes, and schema suggestions. All AI calls execute through the server proxy with store: false.',
      },
      {
        heading: 'Safe Patch Review & Rollback',
        detail:
          'Destructive AI patches always pause for confirmation, and every applied AI change records a one-click Revert entry in AI History.',
      },
    ],
    exampleTitle: 'Test a view query for safe aggregation',
    exampleSql: `SELECT c.id, c.full_name, COALESCE(SUM(a.balance), 0) AS total_balance\nFROM customers c\nLEFT JOIN accounts a ON a.customer_id = c.id\nGROUP BY c.id, c.full_name;`,
    tryTab: 'ai',
    tryLabel: 'Open AI Architect',
    tips: [
      'Perf Audit and the local Crash Test run deterministically in the browser with zero API calls required.',
      'Always re-run Perf Audit after applying fixes to confirm your Grade A convergence.',
    ],
  },
];

interface TrainingManualViewProps {
  onOpenWorkspace: (tab: WorkspaceTab) => void;
  onTrySql: (title: string, sql: string) => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const TrainingManualView: React.FC<TrainingManualViewProps> = ({
  onOpenWorkspace,
  onTrySql,
  onNotify,
}) => {
  const [activeId, setActiveId] = useState(1);
  const [completed, setCompleted] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('dbforge_training_completed_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const active = LESSONS.find((l) => l.id === activeId) || LESSONS[0];
  const Icon = active.icon;
  const isDone = completed.includes(active.id);

  const toggleComplete = (id: number) => {
    setCompleted((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem('dbforge_training_completed_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-w-0 min-h-0 overflow-hidden bg-[#0B0E14]">
      {/* Lesson Rail */}
      <aside className="w-full md:w-[290px] max-h-56 md:max-h-none shrink-0 border-b md:border-b-0 md:border-r border-[#252C3D] bg-[#11151E] p-3 overflow-y-auto flex flex-col gap-2">
        <div className="flex items-center justify-between px-1 pb-2 border-b border-[#252C3D]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#60A5FA]" />
            <h1 className="text-xs font-semibold text-[#E6EAF2]">User Training Manual</h1>
          </div>
          <span className="font-mono text-[10.5px] text-[#10B981] tabular-nums">
            {completed.length}/{LESSONS.length}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          {LESSONS.map((lesson) => {
            const selected = lesson.id === active.id;
            const done = completed.includes(lesson.id);
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => setActiveId(lesson.id)}
                className={`w-full text-left p-2.5 rounded-md border transition-colors flex items-start gap-2.5 cursor-pointer ${
                  selected
                    ? 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[#E6EAF2]'
                    : 'bg-transparent border-transparent hover:bg-[#161B26] text-[#94A0B8] hover:text-[#E6EAF2]'
                }`}
              >
                {done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                ) : (
                  <span className="w-4 h-4 rounded-full border border-[#323B52] text-[10px] font-mono flex items-center justify-center shrink-0 mt-0.5">
                    {lesson.id}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium leading-snug">
                    {lesson.title.replace(/^Lesson \d+ — /, '')}
                  </div>
                  <div className="text-[10.5px] text-[#68758E] mt-0.5">{lesson.duration} read</div>
                </div>
                {selected && <ChevronRight className="w-3.5 h-3.5 text-[#60A5FA] shrink-0 mt-0.5" />}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Lesson Content */}
      <div className="flex-1 overflow-y-auto p-5 md:p-8">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-[#252C3D] pb-4">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[#60A5FA] text-[11px] font-mono uppercase">
                <Icon className="w-4 h-4" />
                <span>Interactive Guide · {active.duration}</span>
              </div>
              <h2 className="text-xl font-semibold text-[#E6EAF2]">{active.title}</h2>
              <p className="text-sm text-[#94A0B8] leading-relaxed">{active.summary}</p>
            </div>
            <button
              type="button"
              onClick={() => toggleComplete(active.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
                isDone
                  ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]'
                  : 'bg-[#161B26] border-[#252C3D] text-[#E6EAF2] hover:border-[#10B981]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isDone ? 'Completed' : 'Mark Complete'}
            </button>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#94A0B8]">
              Step-by-Step Instructions
            </h3>
            {active.steps.map((step, idx) => (
              <div
                key={idx}
                className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D] flex items-start gap-3"
              >
                <span className="w-6 h-6 rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/30 text-[#60A5FA] font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <div>
                  <h4 className="text-sm font-semibold text-[#E6EAF2]">{step.heading}</h4>
                  <p className="text-xs text-[#94A0B8] mt-1 leading-relaxed">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Practical Example */}
          <div className="rounded-lg bg-[#11151E] border border-[#252C3D] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#161B26] border-b border-[#252C3D] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#E6EAF2]">{active.exampleTitle}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyToClipboard(active.exampleSql);
                    onNotify(ok ? 'Example SQL copied' : 'Copy failed', ok ? 'success' : 'error');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#11151E] border border-[#252C3D] text-[11px] text-[#C5CEE0] hover:text-[#E6EAF2] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => onTrySql(active.title.replace(/^Lesson \d+ — /, ''), active.exampleSql)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#3B82F6] hover:bg-[#2563EB] text-[11px] font-semibold text-white cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Try in SQL Editor
                </button>
              </div>
            </div>
            <div className="p-3 bg-[#0D1118] overflow-x-auto">
              <SqlHighlight code={active.exampleSql} language="sql" showLineNumbers={false} />
            </div>
          </div>

          {/* Tips */}
          <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D] space-y-2">
            <h3 className="text-xs font-semibold text-[#F59E0B] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              Pro Tips & Best Practices
            </h3>
            <ul className="list-disc list-inside text-xs text-[#C5CEE0] space-y-1 leading-relaxed">
              {active.tips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>

          {/* Lesson Footer Nav */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#252C3D]">
            <button
              type="button"
              onClick={() => onOpenWorkspace(active.tryTab)}
              className="text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
            >
              {active.tryLabel} →
            </button>
            <div className="flex items-center gap-2">
              {active.id > 1 && (
                <button
                  type="button"
                  onClick={() => setActiveId(active.id - 1)}
                  className="px-3 py-1.5 rounded bg-[#161B26] border border-[#252C3D] text-xs text-[#C5CEE0] hover:text-[#E6EAF2] cursor-pointer"
                >
                  Previous Lesson
                </button>
              )}
              {active.id < LESSONS.length && (
                <button
                  type="button"
                  onClick={() => setActiveId(active.id + 1)}
                  className="px-3 py-1.5 rounded bg-[#3B82F6] hover:bg-[#2563EB] text-xs font-semibold text-white cursor-pointer"
                >
                  Next Lesson
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

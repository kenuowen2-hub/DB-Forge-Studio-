import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import type { CanonicalSchema } from '../types/schema';
import {
  DEFAULT_ERD_EXPORT_OPTIONS,
  compileSchemaSvg,
  computePngDimensions,
  rasterizeSvgToPngBlob,
  type ErdExportTheme,
} from '../utils/erdExport';

interface ErdExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  schema: CanonicalSchema;
  projectName: string;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const PADDING_PRESETS = [
  { label: 'Compact', value: 32 },
  { label: 'Standard', value: 56 },
  { label: 'Generous', value: 96 },
];

const SCALE_PRESETS = [1, 2, 3, 4];

export const ErdExportModal: React.FC<ErdExportModalProps> = ({
  isOpen,
  onClose,
  schema,
  projectName,
  onNotify,
}) => {
  const [theme, setTheme] = useState<ErdExportTheme>(DEFAULT_ERD_EXPORT_OPTIONS.theme);
  const [scale, setScale] = useState<number>(2);
  const [padding, setPadding] = useState<number>(DEFAULT_ERD_EXPORT_OPTIONS.padding);
  const [showGrid, setShowGrid] = useState<boolean>(DEFAULT_ERD_EXPORT_OPTIONS.showGrid);
  const [showGroups, setShowGroups] = useState<boolean>(DEFAULT_ERD_EXPORT_OPTIONS.showGroups);
  const [showCardinality, setShowCardinality] = useState<boolean>(
    DEFAULT_ERD_EXPORT_OPTIONS.showCardinality
  );
  const [showColumnTypes, setShowColumnTypes] = useState<boolean>(
    DEFAULT_ERD_EXPORT_OPTIONS.showColumnTypes
  );
  const [showHeader, setShowHeader] = useState<boolean>(DEFAULT_ERD_EXPORT_OPTIONS.showHeader);
  const [busyPng, setBusyPng] = useState<boolean>(false);
  const [copiedSvg, setCopiedSvg] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const diagram = useMemo(
    () =>
      compileSchemaSvg(schema, projectName, {
        theme,
        padding,
        showGrid,
        showGroups,
        showCardinality,
        showColumnTypes,
        showHeader,
      }),
    [schema, projectName, theme, padding, showGrid, showGroups, showCardinality, showColumnTypes, showHeader]
  );

  const pngDims = useMemo(() => computePngDimensions(diagram, scale), [diagram, scale]);

  const previewUrl = useMemo(() => {
    const blob = new Blob([diagram.svg], { type: 'image/svg+xml;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [diagram.svg]);

  useEffect(() => {
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  if (!isOpen) return null;

  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'dbforge-erd';

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([diagram.svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `${slug}-erd-${theme}.svg`);
    onNotify(`Exported vector ERD (${diagram.width}×${diagram.height} SVG)`, 'success');
  };

  const handleDownloadPng = async () => {
    setBusyPng(true);
    try {
      const blob = await rasterizeSvgToPngBlob(diagram, scale);
      triggerDownload(blob, `${slug}-erd-${pngDims.effectiveScale}x-${theme}.png`);
      onNotify(`Exported high-res PNG (${pngDims.width}×${pngDims.height}px)`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PNG export failed', 'error');
    } finally {
      setBusyPng(false);
    }
  };

  const handleCopySvg = async () => {
    try {
      await navigator.clipboard.writeText(diagram.svg);
      setCopiedSvg(true);
      onNotify('SVG markup copied to clipboard', 'success');
      setTimeout(() => setCopiedSvg(false), 1800);
    } catch {
      onNotify('Clipboard unavailable; use Download SVG instead', 'error');
    }
  };

  const svgKb = Math.max(1, Math.round(new Blob([diagram.svg]).size / 1024));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export ERD Diagram"
        className="flex max-h-[90vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-lg border border-[#252C3D] bg-[#11151E] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#252C3D] bg-[#161B26] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#60A5FA]">
              <ImageIcon className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-[#E6EAF2]">
                Export ERD Diagram
              </h2>
              <p className="text-[11px] text-[#68758E]">
                High-resolution PNG raster or crisp vector SVG · {schema.tables.length} tables, {schema.foreignKeys.length} relations
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Export ERD Diagram"
            className="rounded p-1.5 text-[#68758E] transition hover:bg-[#1E2536] hover:text-[#E6EAF2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
          {/* Controls */}
          <div className="space-y-4 border-b border-[#252C3D] p-4 md:col-span-4 md:border-b-0 md:border-r">
            {/* Theme */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]">
                Theme
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['dark', 'light', 'transparent'] as ErdExportTheme[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setTheme(opt)}
                    className={`rounded-md border px-2 py-1.5 text-[11.5px] font-medium capitalize transition ${
                      theme === opt
                        ? 'border-[#3B82F6] bg-[#1D2940] text-[#E6EAF2]'
                        : 'border-[#252C3D] bg-[#0B0E14] text-[#94A0B8] hover:text-[#E6EAF2]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* PNG Scale */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span className="font-medium uppercase tracking-wider text-[#94A0B8]">
                  PNG Resolution Scale
                </span>
                <span className="font-mono text-[#60A5FA]">
                  {pngDims.width} × {pngDims.height}px
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {SCALE_PRESETS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScale(s)}
                    className={`rounded-md border py-1.5 font-mono text-[12px] font-semibold transition ${
                      scale === s
                        ? 'border-[#3B82F6] bg-[#1D2940] text-[#93C5FD]'
                        : 'border-[#252C3D] bg-[#0B0E14] text-[#94A0B8] hover:text-[#E6EAF2]'
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
              {pngDims.effectiveScale < scale && (
                <p className="mt-1 text-[10px] text-[#F59E0B]">
                  Clamped to {pngDims.effectiveScale}× (max 8192px side) to protect browser memory.
                </p>
              )}
            </div>

            {/* Padding */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]">
                Canvas Padding
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {PADDING_PRESETS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPadding(p.value)}
                    className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition ${
                      padding === p.value
                        ? 'border-[#3B82F6] bg-[#1D2940] text-[#E6EAF2]'
                        : 'border-[#252C3D] bg-[#0B0E14] text-[#94A0B8] hover:text-[#E6EAF2]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Layers / Content Toggles */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]">
                Include Layers
              </div>
              <div className="space-y-1.5 rounded-md border border-[#252C3D] bg-[#0B0E14] p-2.5 text-[12px] text-[#D8DEE9]">
                {[
                  { label: 'Title & stats header', checked: showHeader, set: setShowHeader },
                  { label: 'Domain group frames', checked: showGroups, set: setShowGroups },
                  { label: 'FK cardinality badges', checked: showCardinality, set: setShowCardinality },
                  { label: 'Column types & flags', checked: showColumnTypes, set: setShowColumnTypes },
                  {
                    label: 'Background dot grid',
                    checked: showGrid && theme !== 'transparent',
                    set: setShowGrid,
                    disabled: theme === 'transparent',
                  },
                ].map((item) => (
                  <label
                    key={item.label}
                    className={`flex items-center justify-between py-0.5 ${
                      item.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'
                    }`}
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={item.checked}
                      disabled={item.disabled}
                      onChange={(e) => item.set(e.target.checked)}
                      className="accent-[#3B82F6]"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Output summary */}
            <div className="rounded-md border border-[#252C3D] bg-[#161B26] px-3 py-2 text-[11px] text-[#94A0B8]">
              <div className="flex justify-between">
                <span>SVG vector size</span>
                <span className="font-mono text-[#E6EAF2]">
                  {diagram.width}×{diagram.height} (~{svgKb} KB)
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span>PNG output ({pngDims.effectiveScale}×)</span>
                <span className="font-mono text-[#E6EAF2]">
                  {pngDims.width}×{pngDims.height}px
                </span>
              </div>
            </div>
          </div>

          {/* Live Preview */}
          <div className="flex min-h-[340px] flex-col p-4 md:col-span-8">
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-medium uppercase tracking-wider text-[#94A0B8]">
                Live Preview
              </span>
              <span className="font-mono text-[#68758E]">
                {theme.toUpperCase()} · {diagram.width}×{diagram.height}
              </span>
            </div>
            <div
              className={`flex flex-1 items-center justify-center overflow-auto rounded-md border border-[#252C3D] p-3 ${
                theme === 'transparent'
                  ? 'bg-[linear-gradient(45deg,#1e2433_25%,transparent_25%),linear-gradient(-45deg,#1e2433_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#1e2433_75%),linear-gradient(-45deg,transparent_75%,#1e2433_75%)] bg-[length:16px_16px] [background-position:0_0,0_8px,8px_-8px,-8px_0] bg-[#11151E]'
                  : theme === 'light'
                    ? 'bg-[#E2E8F0]'
                    : 'bg-[#080A0F]'
              }`}
            >
              <img
                src={previewUrl}
                alt="ERD diagram export preview"
                className="max-h-[440px] max-w-full rounded object-contain shadow-lg"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#252C3D] bg-[#161B26] px-5 py-3">
          <button
            type="button"
            onClick={handleCopySvg}
            className="flex items-center gap-1.5 rounded-md border border-[#252C3D] bg-[#11151E] px-3 py-1.5 text-[12px] font-medium text-[#D8DEE9] transition hover:border-[#3B82F6]/50 hover:text-white"
          >
            {copiedSvg ? (
              <Check className="h-3.5 w-3.5 text-[#10B981]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#94A0B8]" />
            )}
            {copiedSvg ? 'Copied SVG' : 'Copy SVG'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#252C3D] bg-[#11151E] px-3.5 py-1.5 text-[12px] font-medium text-[#94A0B8] transition hover:text-[#E6EAF2]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="flex items-center gap-1.5 rounded-md border border-[#3B82F6]/50 bg-[#1D2940] px-3.5 py-1.5 text-[12px] font-semibold text-[#93C5FD] transition hover:bg-[#243656]"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Download SVG
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPng()}
              disabled={busyPng}
              className="flex items-center gap-1.5 rounded-md bg-[#3B82F6] px-4 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#2563EB] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {busyPng ? 'Rendering…' : `Download PNG (${pngDims.effectiveScale}×)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

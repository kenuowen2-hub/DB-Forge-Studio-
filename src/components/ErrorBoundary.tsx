import React from 'react';
import { AlertTriangle, Copy, Download, RefreshCw } from 'lucide-react';
import { copyToClipboard, downloadTextFile } from '../utils/download';
import { loadBackupsFromStorage } from '../utils/backupStore';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  stack: string;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    stack: '',
    copied: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
      stack: error.stack || '',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('DBForge Studio runtime error:', error, info.componentStack);
  }

  private handleCopy = async () => {
    const report = [
      `DBForge Studio Error Report`,
      `Time: ${new Date().toISOString()}`,
      `Message: ${this.state.message}`,
      ``,
      this.state.stack,
    ].join('\n');
    const ok = await copyToClipboard(report);
    if (ok) {
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2000);
    }
  };

  private handleDownloadSafeBackup = () => {
    const backups = loadBackupsFromStorage();
    const payload = backups.length > 0 ? backups[0].snapshot : null;
    if (payload) {
      downloadTextFile(
        `dbforge_recovery_${new Date().toISOString().slice(0, 10)}.dbbuilder.json`,
        JSON.stringify(payload, null, 2),
        'application/json'
      );
      return;
    }
    downloadTextFile(
      'dbforge_error_report.txt',
      `${this.state.message}\n\n${this.state.stack}`,
      'text/plain'
    );
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[#090D16] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-xl border border-rose-500/35 bg-[#101726] p-6 shadow-2xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-rose-500/15 text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">
                DBForge Studio encountered an unexpected error
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                Your local schema snapshots and backups are preserved in browser storage.
              </p>
            </div>
          </div>

          <pre className="rounded-lg border border-slate-800 bg-[#0A0F1A] p-3 text-[11px] font-mono text-rose-300 overflow-x-auto max-h-40 whitespace-pre-wrap">
            {this.state.message}
          </pre>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reload Studio
            </button>
            <button
              type="button"
              onClick={this.handleDownloadSafeBackup}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Recovery Backup
            </button>
            <button
              type="button"
              onClick={this.handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {this.state.copied ? 'Copied' : 'Copy Error Report'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

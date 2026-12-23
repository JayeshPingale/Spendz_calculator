import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet, FileText, Copy, Check, ExternalLink, Download, Upload, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { api } from '../api';
import type { Batch, Expense, User } from '../types';
import { formatDateDDMMYYYY, formatINR, formatSize } from '../utils/format';

export function ExportsPage() {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [mode, setMode] = useState<'detailed' | 'summary'>('detailed');
  const [employee, setEmployee] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [waText, setWaText] = useState('');
  const [copied, setCopied] = useState(false);

  // Instant ad-hoc PDF -> WhatsApp message generator (without saving to DB)
  const [quickMsg, setQuickMsg] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);

  // Pagination for Download Original Receipts table
  const [receiptPage, setReceiptPage] = useState(1);
  const [receiptPageSize, setReceiptPageSize] = useState(10);

  const loadData = async () => {
    const res = await api.getExpenses();
    setBatch(res.batch);
    setExpenses(res.expenses);
    setUsers(res.users);
  };

  const loadMessage = async () => {
    const res = await api.getWhatsAppMessage({ mode, employee, startDate, endDate });
    setWaText(res.text);
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    loadMessage();
  }, [mode, employee, startDate, endDate]);

  const handleCopy = async (txt: string) => {
    await navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleQuickPdfToMsg = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setQuickBusy(true);
    try {
      const scannedItems: Array<{ original_filename: string; preview: any }> = [];
      for (const file of Array.from(files)) {
        const res = await api.scanFiles([file]);
        scannedItems.push(...res.items);
      }
      const groups = new Map<string, Array<{ emp: string; desc: string; amt: number }>>();
      let total = 0;
      for (const it of scannedItems) {
        const d = it.preview.expense_date || new Date().toISOString().slice(0, 10);
        const amt = Number(it.preview.amount || 0);
        total += amt;
        if (!groups.has(d)) groups.set(d, []);
        groups.get(d)!.push({
          emp: (it.preview.employee_name || 'Member').split(/\s+/)[0],
          desc: it.preview.description || it.original_filename,
          amt,
        });
      }
      const sortedDates = Array.from(groups.keys()).sort();
      const first = formatDateDDMMYYYY(sortedDates[0]);
      const last = formatDateDDMMYYYY(sortedDates[sortedDates.length - 1]);
      const lines = [
        'Hi Sir,',
        '',
        `Please find the detailed day-wise expense breakup from *${first}${first !== last ? ` to ${last}` : ''}*. All *${scannedItems.length} expenses* are backed by original PDF/image receipts.`,
        '',
      ];
      for (const d of sortedDates) {
        const items = groups.get(d)!;
        const dTot = items.reduce((s, x) => s + x.amt, 0);
        lines.push(`*${formatDateDDMMYYYY(d)}*`);
        items.forEach((x) => lines.push(`• ${x.emp} – ${x.desc}: ${formatINR(x.amt)}`));
        lines.push(`*Daily Total: ${formatINR(dTot)}*`);
        lines.push('');
      }
      lines.push(`*Grand Total: ${formatINR(total)}*`);
      setQuickMsg(lines.join('\n'));
    } finally {
      setQuickBusy(false);
    }
  };

  const receiptRows = expenses.filter((e) => e.receipt_file_id);
  const receiptTotalPages = Math.max(1, Math.ceil(receiptRows.length / receiptPageSize));
  const safeReceiptPage = Math.min(receiptPage, receiptTotalPages);
  const receiptStartIdx = (safeReceiptPage - 1) * receiptPageSize;
  const pagedReceipts = receiptRows.slice(receiptStartIdx, receiptStartIdx + receiptPageSize);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Exports &amp; WhatsApp Message</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--fg-muted)' }}>
          Active Cycle: <strong>{batch?.label || '—'}</strong> · Download Excel, PDF report, original receipts, or copy WhatsApp message.
        </p>
      </div>

      {/* Download Excel & PDF Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bw-card p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="w-6 h-6 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-sm">Single-Sheet Excel (.xlsx)</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                Member summary + day-wise tables + live SUM / SUMIF formulas.
              </p>
            </div>
          </div>
          <a href={api.exportUrl('excel', batch?.id)} className="bw-btn text-xs shrink-0">
            <Download className="w-3.5 h-3.5" />
            Excel
          </a>
        </div>

        <div className="bw-card p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileText className="w-6 h-6 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-sm">Corporate PDF Report (.pdf)</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                Clean black &amp; white printable day-wise expense summary table.
              </p>
            </div>
          </div>
          <a href={api.exportUrl('pdf', batch?.id)} className="bw-btn text-xs shrink-0">
            <Download className="w-3.5 h-3.5" />
            PDF
          </a>
        </div>
      </div>

      {/* WhatsApp Message Generator */}
      <section className="bw-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-base">WhatsApp Message Generator</h2>
            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
              Auto-generated directly from your saved database entries. Edit if needed, then copy or open WhatsApp.
            </p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              className={mode === 'detailed' ? 'bw-btn text-xs py-1.5 px-3' : 'bw-btn-outline text-xs py-1.5 px-3'}
              onClick={() => setMode('detailed')}
            >
              Detailed Day-Wise
            </button>
            <button
              type="button"
              className={mode === 'summary' ? 'bw-btn text-xs py-1.5 px-3' : 'bw-btn-outline text-xs py-1.5 px-3'}
              onClick={() => setMode('summary')}
            >
              Short Summary
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select className="bw-input" value={employee} onChange={(e) => setEmployee(e.target.value)}>
            <option value="all">All Members</option>
            {users.map((u) => (
              <option key={u.id} value={u.name}>{u.name}</option>
            ))}
          </select>
          <input type="date" className="bw-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <input type="date" className="bw-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>

        <textarea
          className="bw-input font-mono text-xs leading-relaxed"
          rows={14}
          value={waText}
          onChange={(e) => setWaText(e.target.value)}
        />

        <div className="flex flex-wrap gap-2 justify-end">
          <button type="button" className="bw-btn-outline text-xs" onClick={() => handleCopy(waText)}>
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied!' : 'Copy Message'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
            target="_blank"
            rel="noreferrer"
            className="bw-btn text-xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open in WhatsApp
          </a>
        </div>
      </section>

      {/* Instant PDF -> WhatsApp Message Scanner */}
      <section className="bw-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base">Quick Scan PDFs → Instant Message</h2>
            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
              Upload any batch of PDFs just to generate a WhatsApp message immediately.
            </p>
          </div>
          <label className="bw-btn-outline text-xs cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {quickBusy ? 'Scanning…' : 'Upload PDFs'}
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => handleQuickPdfToMsg(e.target.files)}
            />
          </label>
        </div>
        {quickMsg && (
          <div className="space-y-2">
            <textarea
              className="bw-input font-mono text-xs"
              rows={9}
              value={quickMsg}
              onChange={(e) => setQuickMsg(e.target.value)}
            />
            <div className="flex justify-end">
              <button type="button" className="bw-btn text-xs" onClick={() => handleCopy(quickMsg)}>
                <Copy className="w-3.5 h-3.5" />
                Copy Quick Message
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Original Receipts Download Table */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">Download Original Receipts ({receiptRows.length})</h2>
          <div className="flex items-center gap-2 text-xs">
            <span style={{ color: 'var(--fg-muted)' }}>Rows:</span>
            <select
              className="bw-input py-1 px-2 w-auto text-xs"
              value={receiptPageSize}
              onChange={(e) => {
                setReceiptPageSize(Number(e.target.value));
                setReceiptPage(1);
              }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>
        <div className="bw-card overflow-x-auto">
          <table className="bw-table">
            <thead>
              <tr>
                <th className="text-left">Date</th>
                <th className="text-left">Employee</th>
                <th className="text-left">Filename</th>
                <th className="text-right">Amount</th>
                <th className="text-center">Size</th>
                <th className="text-center">Download</th>
              </tr>
            </thead>
            <tbody>
              {pagedReceipts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-6" style={{ color: 'var(--fg-muted)' }}>
                    No receipt files attached yet.
                  </td>
                </tr>
              ) : (
                pagedReceipts.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{formatDateDDMMYYYY(e.expense_date)}</td>
                    <td className="font-medium whitespace-nowrap">{e.employee_name}</td>
                    <td className="truncate max-w-[240px]">{e.receipt_filename}</td>
                    <td className="text-right tabular-nums font-semibold whitespace-nowrap">{formatINR(e.amount)}</td>
                    <td className="text-center whitespace-nowrap">{formatSize(e.receipt_file_size)}</td>
                    <td className="text-center">
                      <a
                        href={api.receiptUrl(e.receipt_file_id!, true)}
                        download
                        className="bw-btn-outline py-1 px-2.5 text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {receiptRows.length > 0 && (
          <div className="bw-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span style={{ color: 'var(--fg-muted)' }}>
              Showing <strong>{receiptStartIdx + 1}–{Math.min(receiptStartIdx + receiptPageSize, receiptRows.length)}</strong> of <strong>{receiptRows.length}</strong> receipts
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="bw-btn-outline py-1 px-2.5 text-xs"
                disabled={safeReceiptPage <= 1}
                onClick={() => setReceiptPage(safeReceiptPage - 1)}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="px-2 tabular-nums font-medium">
                Page {safeReceiptPage} / {receiptTotalPages}
              </span>
              <button
                type="button"
                className="bw-btn-outline py-1 px-2.5 text-xs"
                disabled={safeReceiptPage >= receiptTotalPages}
                onClick={() => setReceiptPage(safeReceiptPage + 1)}
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

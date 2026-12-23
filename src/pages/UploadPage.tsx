import React, { useEffect, useRef, useState } from 'react';
import {
  Upload, Eye, Download, Check, Trash2, AlertTriangle, Plus, Pencil, FileText, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { api } from '../api';
import type { Batch, Expense, ScanPreviewItem, User } from '../types';
import { formatDateDDMMYYYY, formatINR, formatSize } from '../utils/format';
import {
  DeleteExpensePreviewModal,
  EditExpensePreviewModal,
  ReceiptViewerModal,
} from '../components/Modals';
import { useAuth } from '../context/AuthContext';
import { useUpload } from '../context/UploadContext';

export function UploadPage() {
  const { user } = useAuth();
  const {
    queue,
    scanning,
    scanProgress,
    scannedDone,
    scannedTotal,
    statusMsg,
    errorMsg: error,
    setStatusMsg,
    setErrorMsg: setError,
    startUpload,
    updateItem: updateQueueItem,
    removeItem,
    addManualDraft: addDraftInContext,
  } = useUpload();
  const fileRef = useRef<HTMLInputElement>(null);

  const [batch, setBatch] = useState<Batch | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [recentExpenses, setRecentExpenses] = useState<Expense[]>([]);
  const [savingAll, setSavingAll] = useState(false);

  // Pagination state (1st page only)
  const [queuePage, setQueuePage] = useState(1);
  const QUEUE_PAGE_SIZE = 5;
  const [recentPage, setRecentPage] = useState(1);
  const [recentPageSize, setRecentPageSize] = useState(10);

  const [viewReceipt, setViewReceipt] = useState<{ id: number; name: string; mime: string } | null>(null);
  const [editTarget, setEditTarget] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);

  const loadData = async () => {
    try {
      const res = await api.getExpenses();
      setBatch(res.batch);
      setUsers(res.users);
      setRecentExpenses([...res.expenses].reverse());
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    // Runs inside global UploadContext so switching to Settings/Calculations never stops it!
    void startUpload(fileList);
    if (fileRef.current) fileRef.current.value = '';
  };

  const saveOne = async (item: ScanPreviewItem) => {
    if (!item.employee_name || !item.expense_date || !item.description.trim() || !Number(item.amount)) {
      setError(`Please fill Employee, Date, Description, and Amount for "${item.original_filename}".`);
      return;
    }
    setError('');
    try {
      await api.addExpense({
        employee_name: item.employee_name,
        expense_date: item.expense_date,
        expense_time: item.expense_time,
        description: item.description.trim(),
        category: item.category,
        vendor: item.vendor,
        reference_no: item.reference_no,
        route_or_details: item.route_or_details,
        amount: Number(item.amount),
        payment_mode: item.payment_mode,
        receipt_file_id: item.receipt_file_id,
        source: item.source,
      });
      removeItem(item.tempId);
      setStatusMsg(`Added "${item.description}" (${formatINR(item.amount)}) for ${item.employee_name}.`);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const saveAll = async () => {
    setSavingAll(true);
    setError('');
    setStatusMsg('');
    let count = 0;
    const skipped: string[] = [];
    try {
      for (const item of [...queue]) {
        const amtNum = Number(item.amount);
        if (!item.employee_name || !item.expense_date || !item.description.trim() || !Number.isFinite(amtNum) || amtNum <= 0) {
          skipped.push(item.original_filename);
          continue;
        }
        await api.addExpense({
          employee_name: item.employee_name,
          expense_date: item.expense_date,
          expense_time: item.expense_time,
          description: item.description.trim(),
          category: item.category,
          vendor: item.vendor,
          reference_no: item.reference_no,
          route_or_details: item.route_or_details,
          amount: amtNum,
          payment_mode: item.payment_mode,
          receipt_file_id: item.receipt_file_id,
          source: item.source,
        });
        removeItem(item.tempId);
        count += 1;
      }
      if (count > 0) {
        setStatusMsg(`Saved ${count} verified bill(s) to database.`);
      }
      if (skipped.length > 0) {
        setError(
          `Skipped ${skipped.length} bill(s) missing valid Amount / Description: ${skipped.slice(0, 3).join(', ')}. Please fill them in before confirming.`
        );
      }
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingAll(false);
    }
  };

  const addManualDraft = () => {
    addDraftInContext(user?.name || users[0]?.name || '');
  };

  const queueTotalPages = Math.max(1, Math.ceil(queue.length / QUEUE_PAGE_SIZE));
  const safeQueuePage = Math.min(queuePage, queueTotalPages);
  const queueStartIdx = (safeQueuePage - 1) * QUEUE_PAGE_SIZE;
  const pagedQueue = queue.slice(queueStartIdx, queueStartIdx + QUEUE_PAGE_SIZE);

  const recentTotalPages = Math.max(1, Math.ceil(recentExpenses.length / recentPageSize));
  const safeRecentPage = Math.min(recentPage, recentTotalPages);
  const recentStartIdx = (safeRecentPage - 1) * recentPageSize;
  const pagedRecent = recentExpenses.slice(recentStartIdx, recentStartIdx + recentPageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Upload &amp; Preview Bills</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--fg-muted)' }}>
            Active Cycle: <strong>{batch?.label || 'Loading…'}</strong> · Upload PDFs or receipt photos — scan first, preview &amp; confirm before adding.
          </p>
        </div>
        <button type="button" className="bw-btn-outline text-xs" onClick={addManualDraft}>
          <Plus className="w-3.5 h-3.5" />
          Add Manual Draft
        </button>
      </div>

      {/* Upload Dropzone */}
      <div
        className="bw-card p-8 text-center cursor-pointer transition-colors"
        style={{ borderStyle: 'dashed', borderWidth: '2px' }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileRef.current?.click()}
      >
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <Upload className="w-8 h-8 mx-auto mb-2.5" style={{ color: 'var(--fg)' }} />
        <p className="font-semibold text-base">
          {scanning ? `Scanning ${scannedDone} / ${scannedTotal} — ${scanProgress}` : 'Tap or Drop PDF / JPG / PNG Receipts Here'}
        </p>
        <p className="text-xs mt-1" style={{ color: 'var(--fg-muted)' }}>
          Direct parser handles Uber &amp; Rapido PDFs instantly (free) · Gemini AI fallback handles photos &amp; other bills · Max 4 MB/file
        </p>
      </div>

      {statusMsg && (
        <div className="p-3 rounded text-sm flex items-center gap-2" style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border-strong)' }}>
          <Check className="w-4 h-4 shrink-0" />
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded text-sm flex items-center gap-2" style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border-strong)' }}>
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* PREVIEW BILLS QUEUE */}
      <section className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-base font-bold">Preview Bills Queue ({queue.length})</h2>
          {queue.length > 0 && (
            <button type="button" className="bw-btn text-xs" disabled={savingAll} onClick={saveAll}>
              <Check className="w-3.5 h-3.5" />
              {savingAll ? 'Adding All…' : `Confirm & Add All (${queue.length})`}
            </button>
          )}
        </div>

        {queue.length === 0 ? (
          <div className="bw-card p-6 text-center text-sm" style={{ color: 'var(--fg-muted)' }}>
            No pending bills to preview. Upload one or more PDF/image receipts above.
          </div>
        ) : (
          <div className="space-y-4">
            {pagedQueue.map((item) => (
              <div key={item.tempId} className="bw-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2" style={{ borderBottom: '1px solid var(--border)' }}>
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 shrink-0" />
                    <span className="font-semibold text-sm truncate">{item.original_filename}</span>
                    {item.file_size > 0 && (
                      <span className="text-[11px]" style={{ color: 'var(--fg-subtle)' }}>
                        ({formatSize(item.file_size)})
                      </span>
                    )}
                    <span
                      className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded"
                      style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border)' }}
                    >
                      {item.source === 'gemini_ai' ? 'Gemini AI' : item.source === 'pdf_parser' ? 'Direct PDF Parser' : 'Manual'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.receipt_file_id > 0 && (
                      <button
                        type="button"
                        className="bw-btn-outline text-xs py-1 px-2.5"
                        onClick={() =>
                          setViewReceipt({
                            id: item.receipt_file_id,
                            name: item.original_filename,
                            mime: item.mime_type,
                          })
                        }
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Original
                      </button>
                    )}
                    <button
                      type="button"
                      className="bw-btn-outline text-xs py-1 px-2"
                      onClick={() => removeItem(item.tempId)}
                      title="Remove from preview"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {item.duplicate?.isDuplicate && (
                  <div className="p-2.5 text-xs rounded flex items-start gap-2" style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border-strong)' }}>
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div><strong>Duplicate Warning:</strong> {item.duplicate.reason}</div>
                  </div>
                )}
                {item.ai_notice && (
                  <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                    {item.ai_notice}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold uppercase block mb-1" style={{ color: 'var(--fg-muted)' }}>Employee</label>
                    <select
                      className="bw-input"
                      value={item.employee_name}
                      onChange={(e) => updateQueueItem(item.tempId, { employee_name: e.target.value })}
                    >
                      {item.employee_name && !users.some((u) => u.name === item.employee_name) && (
                        <option value={item.employee_name}>{item.employee_name} (from PDF)</option>
                      )}
                      {users.map((u) => (
                        <option key={u.id} value={u.name}>{u.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase block mb-1" style={{ color: 'var(--fg-muted)' }}>Date</label>
                    <input
                      type="date"
                      className="bw-input"
                      value={item.expense_date}
                      onChange={(e) => updateQueueItem(item.tempId, { expense_date: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase block mb-1" style={{ color: 'var(--fg-muted)' }}>Time</label>
                    <input
                      className="bw-input"
                      placeholder="08:37 AM"
                      value={item.expense_time}
                      onChange={(e) => updateQueueItem(item.tempId, { expense_time: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase block mb-1" style={{ color: 'var(--fg-muted)' }}>Amount (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="bw-input tabular-nums font-semibold"
                      placeholder="0.00"
                      value={item.amount}
                      onChange={(e) => updateQueueItem(item.tempId, { amount: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold uppercase block mb-1" style={{ color: 'var(--fg-muted)' }}>Description</label>
                    <input
                      className="bw-input"
                      value={item.description}
                      onChange={(e) => updateQueueItem(item.tempId, { description: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase block mb-1" style={{ color: 'var(--fg-muted)' }}>Category</label>
                    <select
                      className="bw-input"
                      value={item.category}
                      onChange={(e) => updateQueueItem(item.tempId, { category: e.target.value })}
                    >
                      <option>Travel</option>
                      <option>Food</option>
                      <option>Accommodation</option>
                      <option>Supplies</option>
                      <option>Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase block mb-1" style={{ color: 'var(--fg-muted)' }}>Payment</label>
                    <select
                      className="bw-input"
                      value={item.payment_mode}
                      onChange={(e) => updateQueueItem(item.tempId, { payment_mode: e.target.value })}
                    >
                      <option>Cash</option>
                      <option>UPI</option>
                      <option>Card</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button type="button" className="bw-btn text-xs" onClick={() => saveOne(item)}>
                    <Check className="w-3.5 h-3.5" />
                    Confirm &amp; Add Bill
                  </button>
                </div>
              </div>
            ))}

            {queue.length > QUEUE_PAGE_SIZE && (
              <div className="bw-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span style={{ color: 'var(--fg-muted)' }}>
                  Showing <strong>{queueStartIdx + 1}–{Math.min(queueStartIdx + QUEUE_PAGE_SIZE, queue.length)}</strong> of <strong>{queue.length}</strong> in queue
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="bw-btn-outline py-1 px-2.5 text-xs"
                    disabled={safeQueuePage <= 1}
                    onClick={() => setQueuePage(safeQueuePage - 1)}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="px-2 tabular-nums font-medium">
                    Page {safeQueuePage} / {queueTotalPages}
                  </span>
                  <button
                    type="button"
                    className="bw-btn-outline py-1 px-2.5 text-xs"
                    disabled={safeQueuePage >= queueTotalPages}
                    onClick={() => setQueuePage(safeQueuePage + 1)}
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Recently Saved Bills Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">Recently Added Bills ({recentExpenses.length})</h2>
          <div className="flex items-center gap-2 text-xs">
            <span style={{ color: 'var(--fg-muted)' }}>Rows:</span>
            <select
              className="bw-input py-1 px-2 w-auto text-xs"
              value={recentPageSize}
              onChange={(e) => {
                setRecentPageSize(Number(e.target.value));
                setRecentPage(1);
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
                <th className="text-left">Description</th>
                <th className="text-right">Amount</th>
                <th className="text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedRecent.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-6" style={{ color: 'var(--fg-muted)' }}>
                    No bills added in this cycle yet.
                  </td>
                </tr>
              ) : (
                pagedRecent.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{formatDateDDMMYYYY(e.expense_date)}</td>
                    <td className="font-medium whitespace-nowrap">{e.employee_name}</td>
                    <td>{e.description}</td>
                    <td className="text-right tabular-nums font-semibold whitespace-nowrap">{formatINR(e.amount)}</td>
                    <td>
                      <div className="flex items-center justify-center gap-1.5">
                        {e.receipt_file_id && (
                          <>
                            <button
                              type="button"
                              className="bw-btn-outline py-1 px-2 text-xs"
                              title="View Receipt"
                              onClick={() =>
                                setViewReceipt({
                                  id: e.receipt_file_id!,
                                  name: e.receipt_filename || 'receipt',
                                  mime: e.receipt_mime_type || 'application/pdf',
                                })
                              }
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={api.receiptUrl(e.receipt_file_id, true)}
                              download
                              className="bw-btn-outline py-1 px-2 text-xs"
                              title="Download PDF/Image"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          className="bw-btn-outline py-1 px-2 text-xs"
                          title="Edit with preview"
                          onClick={() => setEditTarget(e)}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          className="bw-btn-outline py-1 px-2 text-xs"
                          title="Delete with preview"
                          onClick={() => setDeleteTarget(e)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {recentExpenses.length > 0 && (
          <div className="bw-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span style={{ color: 'var(--fg-muted)' }}>
              Showing <strong>{recentStartIdx + 1}–{Math.min(recentStartIdx + recentPageSize, recentExpenses.length)}</strong> of <strong>{recentExpenses.length}</strong> bills
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="bw-btn-outline py-1 px-2.5 text-xs"
                disabled={safeRecentPage <= 1}
                onClick={() => setRecentPage(safeRecentPage - 1)}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="px-2 tabular-nums font-medium">
                Page {safeRecentPage} / {recentTotalPages}
              </span>
              <button
                type="button"
                className="bw-btn-outline py-1 px-2.5 text-xs"
                disabled={safeRecentPage >= recentTotalPages}
                onClick={() => setRecentPage(safeRecentPage + 1)}
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {viewReceipt && (
        <ReceiptViewerModal
          receiptFileId={viewReceipt.id}
          filename={viewReceipt.name}
          mimeType={viewReceipt.mime}
          onClose={() => setViewReceipt(null)}
        />
      )}
      {editTarget && (
        <EditExpensePreviewModal
          expense={editTarget}
          users={users}
          onClose={() => setEditTarget(null)}
          onSaved={async () => {
            setEditTarget(null);
            await loadData();
          }}
        />
      )}
      {deleteTarget && (
        <DeleteExpensePreviewModal
          expense={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={async () => {
            setDeleteTarget(null);
            await loadData();
          }}
        />
      )}
    </div>
  );
}

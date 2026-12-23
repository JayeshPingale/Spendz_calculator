import React, { useState } from 'react';
import { Download, X, ArrowRight, AlertTriangle } from 'lucide-react';
import { api } from '../api';
import type { Expense, User } from '../types';
import { formatDateDDMMYYYY, formatINR } from '../utils/format';

export function ModalShell({ title, onClose, wide = false, children }: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
      onClick={onClose}
    >
      <div
        className={`bw-card w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} max-w-[96vw] max-h-[92vh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between px-4 sm:px-5 py-3"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <h3 className="font-semibold text-sm sm:text-base truncate pr-2">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:opacity-70 cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ReceiptViewerModal({
  receiptFileId,
  filename,
  mimeType,
  onClose,
}: {
  receiptFileId: number;
  filename: string;
  mimeType: string;
  onClose: () => void;
}) {
  const isPdf = mimeType?.includes('pdf') || filename?.toLowerCase().endsWith('.pdf');
  const viewUrl = api.receiptUrl(receiptFileId, false);
  const downloadUrl = api.receiptUrl(receiptFileId, true);

  return (
    <ModalShell title={`Receipt: ${filename}`} onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            Stored online inside database · {isPdf ? 'PDF Document' : 'Image Receipt'}
          </span>
          <a href={downloadUrl} download={filename} className="bw-btn text-xs py-1.5 px-3">
            <Download className="w-3.5 h-3.5" />
            Download Original
          </a>
        </div>
        <div
          className="rounded overflow-hidden flex items-center justify-center min-h-[420px]"
          style={{ border: '1px solid var(--border)', backgroundColor: 'var(--bg-subtle)' }}
        >
          {isPdf ? (
            <iframe src={viewUrl} title={filename} className="w-full h-[65vh]" />
          ) : (
            <img src={viewUrl} alt={filename} className="max-h-[65vh] w-auto object-contain" />
          )}
        </div>
      </div>
    </ModalShell>
  );
}

export function EditExpensePreviewModal({
  expense,
  users,
  onClose,
  onSaved,
}: {
  expense: Expense;
  users: User[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    employee_name: expense.employee_name,
    expense_date: expense.expense_date,
    expense_time: expense.expense_time,
    description: expense.description,
    category: expense.category,
    vendor: expense.vendor,
    amount: String(expense.amount),
    payment_mode: expense.payment_mode || 'Cash',
    reference_no: expense.reference_no || '',
  });
  const [step, setStep] = useState<'edit' | 'preview'>('edit');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleConfirmSave = async () => {
    setSaving(true);
    setError('');
    try {
      await api.editExpense(expense.id, {
        ...form,
        amount: Number(form.amount),
      });
      onSaved();
    } catch (err: any) {
      setError(err.message);
      setStep('edit');
    } finally {
      setSaving(false);
    }
  };

  const changes: Array<[string, string, string]> = [];
  if (form.employee_name !== expense.employee_name) changes.push(['Employee', expense.employee_name, form.employee_name]);
  if (form.expense_date !== expense.expense_date) changes.push(['Date', formatDateDDMMYYYY(expense.expense_date), formatDateDDMMYYYY(form.expense_date)]);
  if (form.expense_time !== expense.expense_time) changes.push(['Time', expense.expense_time || '—', form.expense_time || '—']);
  if (form.description !== expense.description) changes.push(['Description', expense.description, form.description]);
  if (form.category !== expense.category) changes.push(['Category', expense.category, form.category]);
  if (Number(form.amount) !== Number(expense.amount)) changes.push(['Amount', formatINR(expense.amount), formatINR(form.amount)]);
  if (form.vendor !== expense.vendor) changes.push(['Vendor', expense.vendor || '—', form.vendor || '—']);
  if (form.payment_mode !== expense.payment_mode) changes.push(['Payment', expense.payment_mode || '—', form.payment_mode || '—']);

  return (
    <ModalShell title={step === 'edit' ? 'Edit Expense' : 'Preview Changes Before Saving'} onClose={onClose}>
      {error && (
        <div className="mb-3 p-2.5 text-xs rounded" style={{ border: '1px solid var(--border-strong)', backgroundColor: 'var(--bg-muted)' }}>
          {error}
        </div>
      )}

      {step === 'edit' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Employee</label>
              <select
                className="bw-input"
                value={form.employee_name}
                onChange={(e) => setForm({ ...form, employee_name: e.target.value })}
              >
                {form.employee_name && !users.some((u) => u.name === form.employee_name) && (
                  <option value={form.employee_name}>{form.employee_name}</option>
                )}
                {users.map((u) => (
                  <option key={u.id} value={u.name}>{u.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Date</label>
              <input
                type="date"
                className="bw-input"
                value={form.expense_date}
                onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Time</label>
              <input
                className="bw-input"
                placeholder="e.g. 08:37 AM"
                value={form.expense_time}
                onChange={(e) => setForm({ ...form, expense_time: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                className="bw-input tabular-nums"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium block mb-1">Description</label>
            <input
              className="bw-input"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium block mb-1">Category</label>
              <select
                className="bw-input"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option>Travel</option>
                <option>Food</option>
                <option>Accommodation</option>
                <option>Supplies</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Vendor</label>
              <input
                className="bw-input"
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Payment Mode</label>
              <select
                className="bw-input"
                value={form.payment_mode}
                onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}
              >
                <option>Cash</option>
                <option>UPI</option>
                <option>Card</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
            <button type="button" className="bw-btn-outline" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="bw-btn"
              onClick={() => {
                if (!form.description.trim() || Number(form.amount) <= 0) {
                  setError('Description and positive amount are required.');
                  return;
                }
                setError('');
                setStep('preview');
              }}
            >
              Preview Changes <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {changes.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>No fields were changed.</p>
          ) : (
            <table className="bw-table">
              <thead>
                <tr>
                  <th className="text-left">Field</th>
                  <th className="text-left">Before</th>
                  <th className="text-left">After</th>
                </tr>
              </thead>
              <tbody>
                {changes.map(([field, before, after]) => (
                  <tr key={field}>
                    <td className="font-medium">{field}</td>
                    <td style={{ color: 'var(--fg-muted)' }} className="line-through">{before}</td>
                    <td className="font-semibold">{after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            This edit will be recorded permanently in the Audit Log inside Settings.
          </p>
          <div className="flex justify-end gap-2 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
            <button type="button" className="bw-btn-outline" onClick={() => setStep('edit')}>Back to Edit</button>
            <button
              type="button"
              className="bw-btn"
              disabled={saving || changes.length === 0}
              onClick={handleConfirmSave}
            >
              {saving ? 'Saving…' : 'Confirm & Save'}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}

export function DeleteExpensePreviewModal({
  expense,
  onClose,
  onDeleted,
}: {
  expense: Expense;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await api.deleteExpense(expense.id);
      onDeleted();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title="Preview Delete Confirmation" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 p-3 rounded text-sm" style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border)' }}>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p>
            This expense will be removed from the active list and <strong>safely moved to History</strong>.
            Data is <strong>never permanently deleted</strong> and can be restored anytime from Settings.
          </p>
        </div>

        <table className="bw-table">
          <tbody>
            <tr><td className="font-medium w-32">Date</td><td>{formatDateDDMMYYYY(expense.expense_date)} {expense.expense_time}</td></tr>
            <tr><td className="font-medium">Employee</td><td>{expense.employee_name}</td></tr>
            <tr><td className="font-medium">Description</td><td>{expense.description}</td></tr>
            <tr><td className="font-medium">Category</td><td>{expense.category}</td></tr>
            <tr><td className="font-medium">Amount</td><td className="font-bold tabular-nums">{formatINR(expense.amount)}</td></tr>
            <tr><td className="font-medium">Receipt</td><td>{expense.receipt_filename || 'None'}</td></tr>
          </tbody>
        </table>

        <div className="flex justify-end gap-2 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
          <button type="button" className="bw-btn-outline" onClick={onClose}>Cancel</button>
          <button type="button" className="bw-btn" disabled={busy} onClick={handleConfirm}>
            {busy ? 'Moving…' : 'Confirm Move to History'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

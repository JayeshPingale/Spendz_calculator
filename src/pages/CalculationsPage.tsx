import React, { useEffect, useState } from 'react';
import { Eye, Download, Pencil, Trash2, Search } from 'lucide-react';
import { api } from '../api';
import type { Batch, Expense, ExpenseSummary, User } from '../types';
import { formatINR } from '../utils/format';
import {
  DeleteExpensePreviewModal,
  EditExpensePreviewModal,
  ReceiptViewerModal,
} from '../components/Modals';

export function CalculationsPage() {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);
  const [search, setSearch] = useState('');
  const [employee, setEmployee] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [viewReceipt, setViewReceipt] = useState<{ id: number; name: string; mime: string } | null>(null);
  const [editTarget, setEditTarget] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);

  const load = async () => {
    const res = await api.getExpenses({ search, employee, startDate, endDate });
    setBatch(res.batch);
    setUsers(res.users);
    setSummary(res.summary);
  };

  useEffect(() => {
    load();
  }, [employee, startDate, endDate]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [search]);

  const activeMembers = summary?.memberSummary.filter((m) => m.item_count > 0) || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Calculations</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--fg-muted)' }}>
          Active Cycle: <strong>{batch?.label || '—'}</strong> · Exact same day-wise layout as your Excel sheet.
        </p>
      </div>

      {/* 4 Simple B&W KPI Cards (no charts!) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Grand Total', formatINR(summary?.grand_total || 0)],
          ['Total Bills', String(summary?.total_items || 0)],
          ['Active Members', String(summary?.active_members || 0)],
          ['Days Covered', String(summary?.total_days || 0)],
        ].map(([label, val]) => (
          <div key={label} className="bw-card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>
              {label}
            </div>
            <div className="text-xl md:text-2xl font-bold tabular-nums mt-1">{val}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bw-card p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5" style={{ color: 'var(--fg-subtle)' }} />
          <input
            className="bw-input pl-8"
            placeholder="Search description, vendor…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="bw-input" value={employee} onChange={(e) => setEmployee(e.target.value)}>
          <option value="all">All Members</option>
          {users.map((u) => (
            <option key={u.id} value={u.name}>{u.name}</option>
          ))}
        </select>
        <input type="date" className="bw-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <input type="date" className="bw-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </div>

      {/* Member-Wise Summary Table (matches Excel top table) */}
      <section className="space-y-2.5">
        <h2 className="text-base font-bold">Member-Wise Total</h2>
        <div className="bw-card overflow-x-auto">
          <table className="bw-table">
            <thead>
              <tr>
                <th className="text-left">Employee</th>
                <th className="text-center">Items</th>
                <th className="text-right">Total Spent</th>
              </tr>
            </thead>
            <tbody>
              {activeMembers.length === 0 ? (
                <tr>
                  <td colSpan={3} className="text-center py-6" style={{ color: 'var(--fg-muted)' }}>
                    No expenses matching filter.
                  </td>
                </tr>
              ) : (
                activeMembers.map((m) => (
                  <tr key={m.employee_name}>
                    <td className="font-medium">{m.employee_name}</td>
                    <td className="text-center tabular-nums">{m.item_count}</td>
                    <td className="text-right tabular-nums font-semibold">{formatINR(m.total_spent)}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr>
                <td>GRAND TOTAL</td>
                <td className="text-center tabular-nums">{summary?.total_items || 0}</td>
                <td className="text-right tabular-nums">{formatINR(summary?.grand_total || 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Day-Wise Tables (exact same format as Excel!) */}
      <section className="space-y-5">
        <h2 className="text-base font-bold">Day-Wise Expense Breakdown</h2>

        {(summary?.dailyGroups || []).length === 0 ? (
          <div className="bw-card p-6 text-center text-sm" style={{ color: 'var(--fg-muted)' }}>
            No expenses recorded in this cycle yet.
          </div>
        ) : (
          summary!.dailyGroups.map((dg) => (
            <div key={dg.date} className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-bold tracking-tight">
                  {dg.date_display}{' '}
                  <span className="font-normal text-xs" style={{ color: 'var(--fg-muted)' }}>
                    ({dg.items.length} item{dg.items.length === 1 ? '' : 's'})
                  </span>
                </h3>
                <span className="text-xs font-semibold tabular-nums">{formatINR(dg.daily_total)}</span>
              </div>
              <div className="bw-card overflow-x-auto">
                <table className="bw-table">
                  <thead>
                    <tr>
                      <th className="text-left">Employee</th>
                      <th className="text-left">Expense Description</th>
                      <th className="text-center">Category</th>
                      <th className="text-right">Amount</th>
                      <th className="text-center">Receipt / Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dg.items.map((e) => (
                      <tr key={e.id}>
                        <td className="font-medium whitespace-nowrap">{e.employee_name}</td>
                        <td>
                          <div>{e.description}</div>
                          {e.expense_time && (
                            <div className="text-[11px]" style={{ color: 'var(--fg-subtle)' }}>
                              {e.expense_time} {e.reference_no ? `· ${e.reference_no}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="text-center whitespace-nowrap">{e.category}</td>
                        <td className="text-right tabular-nums font-semibold whitespace-nowrap">{formatINR(e.amount)}</td>
                        <td>
                          <div className="flex items-center justify-center gap-1.5">
                            {e.receipt_file_id && (
                              <>
                                <button
                                  type="button"
                                  className="bw-btn-outline py-1 px-2 text-xs"
                                  title="View Original"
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
                                  title="Download PDF"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              </>
                            )}
                            <button
                              type="button"
                              className="bw-btn-outline py-1 px-2 text-xs"
                              title="Edit (with preview)"
                              onClick={() => setEditTarget(e)}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              className="bw-btn-outline py-1 px-2 text-xs"
                              title="Delete (with preview)"
                              onClick={() => setDeleteTarget(e)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3}>Daily Total ({dg.date_display})</td>
                      <td className="text-right tabular-nums">{formatINR(dg.daily_total)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ))
        )}

        {/* Final Grand Total Bar */}
        {(summary?.dailyGroups || []).length > 0 && (
          <div
            className="rounded-lg px-5 py-4 flex items-center justify-between"
            style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-fg)' }}
          >
            <span className="font-bold text-sm md:text-base tracking-tight">
              GRAND TOTAL (ALL DATES · {summary?.total_items} ITEMS)
            </span>
            <span className="font-bold text-lg md:text-xl tabular-nums">
              {formatINR(summary?.grand_total || 0)}
            </span>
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
            await load();
          }}
        />
      )}
      {deleteTarget && (
        <DeleteExpensePreviewModal
          expense={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={async () => {
            setDeleteTarget(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

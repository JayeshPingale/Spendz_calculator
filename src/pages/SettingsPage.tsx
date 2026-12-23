import React, { useEffect, useState } from 'react';
import { Sun, Moon, RotateCcw, KeyRound, Users, Archive, LogOut, Check, AlertTriangle, Pencil } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { AppSettings, AuditLog, Batch, Expense, User } from '../types';
import { formatDateDDMMYYYY, formatDateTime, formatINR } from '../utils/format';
import { ModalShell } from '../components/Modals';

export function SettingsPage() {
  const { user, theme, setTheme, logout } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [aiMode, setAiMode] = useState<'auto' | 'direct_only'>('auto');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [senderName, setSenderName] = useState('Jayesh');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // History & restore
  const [batches, setBatches] = useState<Batch[]>([]);
  const [deletedExpenses, setDeletedExpenses] = useState<Expense[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);

  // Soft Reset Preview modal
  const [showResetModal, setShowResetModal] = useState(false);
  const [archiveLabel, setArchiveLabel] = useState('');
  const [newLabel, setNewLabel] = useState('');

  // Members
  const [members, setMembers] = useState<User[]>([]);
  const [newMember, setNewMember] = useState({ name: '', email: '', password: '', role: 'member' });

  // Change own password
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  // Admin reset member password
  const [resetMemberTarget, setResetMemberTarget] = useState<User | null>(null);
  const [resetMemberPw, setResetMemberPw] = useState('');
  // Admin edit member details
  const [editMemberTarget, setEditMemberTarget] = useState<User | null>(null);
  const [editMemberForm, setEditMemberForm] = useState({
    name: '',
    short_name: '',
    email: '',
    role: 'member' as 'admin' | 'member',
    active: true,
    sync_expenses: true,
  });

  const loadAll = async () => {
    const s = await api.getSettings();
    setSettings(s);
    setAiMode(s.ai_mode);
    setSenderName(s.sender_name);

    const u = await api.getUsers();
    setMembers(u);

    if (isAdmin) {
      const h = await api.getHistory();
      setBatches(h.batches);
      setDeletedExpenses(h.deletedExpenses);
      setLogs(h.logs);
    }
  };

  useEffect(() => {
    loadAll().catch((e) => setErr(e.message));
  }, []);

  const flash = (m: string) => {
    setMsg(m);
    setErr('');
    setTimeout(() => setMsg(''), 3500);
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.updateSettings({
        ai_mode: aiMode,
        sender_name: senderName,
        ...(apiKeyInput.trim() ? { gemini_api_key: apiKeyInput.trim() } : {}),
      });
      setApiKeyInput('');
      flash('Settings saved securely.');
      await loadAll();
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const handleConfirmReset = async () => {
    try {
      await api.resetBatch(archiveLabel, newLabel);
      setShowResetModal(false);
      setArchiveLabel('');
      setNewLabel('');
      flash('Current cycle archived safely (no data deleted) & new cycle started!');
      await loadAll();
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const handleRestoreBatch = async (b: Batch) => {
    try {
      await api.restoreBatch(b.id);
      flash(`Restored "${b.label}" as active cycle.`);
      await loadAll();
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const handleRestoreExpense = async (id: number) => {
    try {
      await api.restoreExpense(id);
      flash(`Expense #${id} restored.`);
      await loadAll();
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createUser(newMember);
      setNewMember({ name: '', email: '', password: '', role: 'member' });
      flash('New team member added.');
      await loadAll();
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) {
      setErr('New password must be at least 8 characters long.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setErr('New passwords do not match.');
      return;
    }
    try {
      await api.changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      flash('Your password has been updated.');
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const handleAdminResetMemberPw = async () => {
    if (!resetMemberTarget || resetMemberPw.length < 8) {
      setErr('Password must be at least 8 characters.');
      return;
    }
    try {
      await api.updateUser(resetMemberTarget.id, { password: resetMemberPw });
      flash(`Password reset for ${resetMemberTarget.name}.`);
      setResetMemberTarget(null);
      setResetMemberPw('');
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const openEditMember = (m: User) => {
    setEditMemberTarget(m);
    setEditMemberForm({
      name: m.name,
      short_name: m.short_name || m.name.split(/\s+/)[0],
      email: m.email,
      role: m.role,
      active: m.active,
      sync_expenses: true,
    });
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMemberTarget) return;
    if (!editMemberForm.name.trim() || !editMemberForm.email.trim()) {
      setErr('Name and email are required.');
      return;
    }
    try {
      await api.updateUser(editMemberTarget.id, {
        name: editMemberForm.name.trim(),
        short_name: editMemberForm.short_name.trim(),
        email: editMemberForm.email.trim(),
        role: editMemberForm.role,
        active: editMemberForm.active,
        sync_expenses: editMemberForm.sync_expenses,
      });
      flash(`Updated member "${editMemberForm.name.trim()}".`);
      setEditMemberTarget(null);
      await loadAll();
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const activeBatch = batches.find((b) => b.is_active);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings &amp; History</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--fg-muted)' }}>
          Theme switcher, AI API key, safe soft-reset, history restore &amp; team accounts.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded text-sm flex items-center gap-2" style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border-strong)' }}>
          <Check className="w-4 h-4 shrink-0" />
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded text-sm flex items-center gap-2" style={{ backgroundColor: 'var(--bg-muted)', border: '1px solid var(--border-strong)' }}>
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {err}
        </div>
      )}

      {/* 1. Theme Switcher (pure Black & White) */}
      <section className="bw-card p-5 space-y-3">
        <h2 className="font-bold text-base">Theme (Black &amp; White)</h2>
        <div className="grid grid-cols-2 gap-3 max-w-md">
          <button
            type="button"
            className={theme === 'light' ? 'bw-btn py-3' : 'bw-btn-outline py-3'}
            onClick={() => setTheme('light')}
          >
            <Sun className="w-4 h-4" />
            Light (White / Black)
          </button>
          <button
            type="button"
            className={theme === 'dark' ? 'bw-btn py-3' : 'bw-btn-outline py-3'}
            onClick={() => setTheme('dark')}
          >
            <Moon className="w-4 h-4" />
            Dark (Black / White)
          </button>
        </div>
        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
          Database engine: <strong>{settings?.db_mode === 'neon' ? 'Neon Postgres (Cloud)' : 'SQLite (Local Dev Mode)'}</strong>
        </p>
      </section>

      {/* Change My Password (all authenticated users) */}
      <section className="bw-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4" />
          <h2 className="font-bold text-base">Change My Password</h2>
        </div>
        <form onSubmit={handleChangeOwnPassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
          <input
            type="password"
            className="bw-input"
            required
            placeholder="Current password"
            value={pwForm.currentPassword}
            onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
          />
          <input
            type="password"
            className="bw-input"
            required
            minLength={8}
            placeholder="New password (min 8)"
            value={pwForm.newPassword}
            onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
          />
          <input
            type="password"
            className="bw-input"
            required
            minLength={8}
            placeholder="Confirm new password"
            value={pwForm.confirmPassword}
            onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
          />
          <div>
            <button type="submit" className="bw-btn text-xs">Update Password</button>
          </div>
        </form>
      </section>

      {/* 2. AI Scanner & API Key (Admin only) */}
      {isAdmin && (
        <section className="bw-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4" />
            <h2 className="font-bold text-base">AI Scanner &amp; Gemini API Key</h2>
          </div>
          <form onSubmit={handleSaveAiSettings} className="space-y-3 max-w-xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium block mb-1">Scanner Mode</label>
                <select className="bw-input" value={aiMode} onChange={(e) => setAiMode(e.target.value as any)}>
                  <option value="auto">Auto (Direct Parser + Gemini Fallback)</option>
                  <option value="direct_only">Direct PDF Parser Only (Free)</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">WhatsApp Sign-off Name</label>
                <input className="bw-input" value={senderName} onChange={(e) => setSenderName(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">
                Gemini API Key{' '}
                <span style={{ color: 'var(--fg-muted)' }}>
                  ({settings?.gemini_key_configured ? `Configured via ${settings.gemini_key_source}: ${settings.gemini_key_masked}` : 'Not configured yet'})
                </span>
              </label>
              <input
                type="password"
                className="bw-input font-mono"
                placeholder="Paste new AIza… key to save in DB (leave blank to keep current)"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
              <p className="text-[11px] mt-1" style={{ color: 'var(--fg-subtle)' }}>
                Stored server-side only (never exposed in browser bundle). You can also set <code>GEMINI_API_KEY</code> in Vercel Environment Variables.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="submit" className="bw-btn text-xs">Save AI &amp; Export Settings</button>
              {settings?.gemini_key_source === 'database' && (
                <button
                  type="button"
                  className="bw-btn-outline text-xs"
                  onClick={async () => {
                    await api.updateSettings({ gemini_api_key: '__CLEAR__' });
                    flash('Cleared stored Gemini API key.');
                    await loadAll();
                  }}
                >
                  Clear DB Key
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* 3. Soft Reset (Never Deletes Data!) */}
      {isAdmin && (
        <section className="bw-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4" />
            <h2 className="font-bold text-base">Reset Cycle (Archive Only — Data Never Deleted)</h2>
          </div>
          <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
            Active Cycle: <strong>{activeBatch?.label || '—'}</strong> ({activeBatch?.item_count || 0} items · {formatINR(activeBatch?.total_amount || 0)}).
            Resetting archives this batch safely so you can start a fresh cycle, and you can restore any archived batch anytime below.
          </p>
          <button
            type="button"
            className="bw-btn text-xs"
            onClick={() => {
              setArchiveLabel(activeBatch?.label || 'Archived Cycle');
              setNewLabel(`New Cycle (${new Date().toLocaleDateString('en-GB')})`);
              setShowResetModal(true);
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Preview Soft Reset &amp; Start Fresh Cycle
          </button>
        </section>
      )}

      {/* 4. History & Restore (Batches + Deleted Expenses + Audit Log) */}
      {isAdmin && (
        <>
          <section className="space-y-2.5">
            <h2 className="text-base font-bold">Batch History &amp; Restore</h2>
            <div className="bw-card overflow-x-auto">
              <table className="bw-table">
                <thead>
                  <tr>
                    <th className="text-left">Cycle Label</th>
                    <th className="text-center">Items</th>
                    <th className="text-right">Total</th>
                    <th className="text-center">Status</th>
                    <th className="text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((b) => (
                    <tr key={b.id}>
                      <td className="font-medium">
                        <div>{b.label}</div>
                        <div className="text-[11px]" style={{ color: 'var(--fg-subtle)' }}>
                          Created: {formatDateTime(b.created_at)} {b.archived_at ? `· Archived: ${formatDateTime(b.archived_at)}` : ''}
                        </div>
                      </td>
                      <td className="text-center tabular-nums">{b.item_count}</td>
                      <td className="text-right tabular-nums font-semibold">{formatINR(b.total_amount)}</td>
                      <td className="text-center text-xs font-semibold">{b.is_active ? 'ACTIVE' : 'ARCHIVED'}</td>
                      <td className="text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <a href={api.exportUrl('excel', b.id)} className="bw-btn-outline py-1 px-2 text-xs">Excel</a>
                          {!b.is_active && (
                            <button type="button" className="bw-btn py-1 px-2 text-xs" onClick={() => handleRestoreBatch(b)}>
                              Restore
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-base font-bold">Deleted Expenses (Restorable — {deletedExpenses.length})</h2>
            <div className="bw-card overflow-x-auto">
              <table className="bw-table">
                <thead>
                  <tr>
                    <th className="text-left">Date</th>
                    <th className="text-left">Employee</th>
                    <th className="text-left">Description</th>
                    <th className="text-right">Amount</th>
                    <th className="text-center">Deleted At</th>
                    <th className="text-center">Restore</th>
                  </tr>
                </thead>
                <tbody>
                  {deletedExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-5" style={{ color: 'var(--fg-muted)' }}>
                        No deleted expenses.
                      </td>
                    </tr>
                  ) : (
                    deletedExpenses.map((e) => (
                      <tr key={e.id}>
                        <td>{formatDateDDMMYYYY(e.expense_date)}</td>
                        <td className="font-medium">{e.employee_name}</td>
                        <td>{e.description}</td>
                        <td className="text-right tabular-nums font-semibold">{formatINR(e.amount)}</td>
                        <td className="text-center text-xs">{formatDateTime(e.deleted_at)}</td>
                        <td className="text-center">
                          <button type="button" className="bw-btn py-1 px-2.5 text-xs" onClick={() => handleRestoreExpense(e.id)}>
                            Restore
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold">Team Members</h2>
              <button
                type="button"
                className="bw-btn-outline py-1.5 px-3 text-xs"
                onClick={async () => {
                  try {
                    const res = await api.syncMemberNames();
                    flash(`Synced ${res.synced_members} member name(s) across Calculations, Excel, PDF & WhatsApp messages!`);
                    await loadAll();
                  } catch (error: any) {
                    setErr(error.message);
                  }
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Sync Full Names to All Bills
              </button>
            </div>
            <div className="bw-card overflow-x-auto">
              <table className="bw-table">
                <thead>
                  <tr>
                    <th className="text-left">Name</th>
                    <th className="text-left">Email</th>
                    <th className="text-center">Role</th>
                    <th className="text-center">Status</th>
                    <th className="text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td className="font-medium">{m.name}</td>
                      <td>{m.email}</td>
                      <td className="text-center uppercase text-xs font-semibold">{m.role}</td>
                      <td className="text-center text-xs">{m.active ? 'Active' : 'Inactive'}</td>
                      <td className="text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            className="bw-btn-outline py-1 px-2.5 text-xs"
                            onClick={() => openEditMember(m)}
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            className="bw-btn-outline py-1 px-2.5 text-xs"
                            onClick={() => {
                              setResetMemberTarget(m);
                              setResetMemberPw('');
                            }}
                          >
                            Reset Password
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleCreateMember} autoComplete="off" className="bw-card p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
              <div>
                <label className="text-[11px] font-medium block mb-1">Full Name</label>
                <input className="bw-input" required autoComplete="off" value={newMember.name} onChange={(e) => setNewMember({ ...newMember, name: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] font-medium block mb-1">Email</label>
                <input type="email" className="bw-input" required autoComplete="off" value={newMember.email} onChange={(e) => setNewMember({ ...newMember, email: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] font-medium block mb-1">Password</label>
                <input type="password" className="bw-input" required autoComplete="new-password" value={newMember.password} onChange={(e) => setNewMember({ ...newMember, password: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] font-medium block mb-1">Role</label>
                <select className="bw-input" value={newMember.role} onChange={(e) => setNewMember({ ...newMember, role: e.target.value })}>
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button type="submit" className="bw-btn text-xs py-2.5">
                <Users className="w-3.5 h-3.5" />
                Add Member
              </button>
            </form>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-base font-bold">Audit Log (Permanent History)</h2>
            <div className="bw-card overflow-x-auto max-h-80 overflow-y-auto">
              <table className="bw-table">
                <thead>
                  <tr>
                    <th className="text-left">Time</th>
                    <th className="text-left">Action</th>
                    <th className="text-left">By</th>
                    <th className="text-left">Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap text-xs">{formatDateTime(l.created_at)}</td>
                      <td className="whitespace-nowrap text-xs font-semibold">{l.action}</td>
                      <td className="whitespace-nowrap text-xs">{l.actor_name}</td>
                      <td className="text-xs">{l.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Logout Button */}
      <div className="pt-2">
        <button type="button" className="bw-btn-outline text-sm" onClick={logout}>
          <LogOut className="w-4 h-4" />
          Sign Out ({user?.name})
        </button>
      </div>

      {showResetModal && (
        <ModalShell title="Preview Soft Reset (No Data Will Be Deleted)" onClose={() => setShowResetModal(false)}>
          <div className="space-y-4">
            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
              <strong>{activeBatch?.item_count || 0} expenses ({formatINR(activeBatch?.total_amount || 0)})</strong> will be archived safely under Batch History so you can view, export, or restore them anytime.
            </p>
            <div>
              <label className="text-xs font-medium block mb-1">Archive Name for Current Data</label>
              <input className="bw-input" value={archiveLabel} onChange={(e) => setArchiveLabel(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Name for New Active Cycle</label>
              <input className="bw-input" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
              <button type="button" className="bw-btn-outline" onClick={() => setShowResetModal(false)}>Cancel</button>
              <button type="button" className="bw-btn" onClick={handleConfirmReset}>Confirm Archive &amp; Reset</button>
            </div>
          </div>
        </ModalShell>
      )}

      {editMemberTarget && (
        <ModalShell title={`Edit Member — ${editMemberTarget.name}`} onClose={() => setEditMemberTarget(null)}>
          <form onSubmit={handleSaveEditMember} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium block mb-1">Full Name</label>
                <input
                  className="bw-input"
                  required
                  value={editMemberForm.name}
                  onChange={(e) => setEditMemberForm({ ...editMemberForm, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">Short Name (for PDF/Msg)</label>
                <input
                  className="bw-input"
                  value={editMemberForm.short_name}
                  onChange={(e) => setEditMemberForm({ ...editMemberForm, short_name: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Email</label>
              <input
                type="email"
                className="bw-input"
                required
                value={editMemberForm.email}
                onChange={(e) => setEditMemberForm({ ...editMemberForm, email: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium block mb-1">Role</label>
                <select
                  className="bw-input"
                  value={editMemberForm.role}
                  onChange={(e) => setEditMemberForm({ ...editMemberForm, role: e.target.value as 'admin' | 'member' })}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">Status</label>
                <select
                  className="bw-input"
                  value={editMemberForm.active ? 'active' : 'inactive'}
                  onChange={(e) => setEditMemberForm({ ...editMemberForm, active: e.target.value === 'active' })}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer pt-1" style={{ color: 'var(--fg-muted)' }}>
              <input
                type="checkbox"
                checked={editMemberForm.sync_expenses}
                onChange={(e) => setEditMemberForm({ ...editMemberForm, sync_expenses: e.target.checked })}
              />
              Also rename this member on existing saved expenses
            </label>
            <div className="flex justify-end gap-2 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
              <button type="button" className="bw-btn-outline" onClick={() => setEditMemberTarget(null)}>Cancel</button>
              <button type="submit" className="bw-btn">Save Changes</button>
            </div>
          </form>
        </ModalShell>
      )}

      {resetMemberTarget && (
        <ModalShell title={`Reset Password — ${resetMemberTarget.name}`} onClose={() => setResetMemberTarget(null)}>
          <div className="space-y-4">
            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
              Set a new password (min 8 characters) for <strong>{resetMemberTarget.email}</strong>.
            </p>
            <input
              type="password"
              className="bw-input"
              minLength={8}
              placeholder="New password (min 8 chars)"
              value={resetMemberPw}
              onChange={(e) => setResetMemberPw(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="bw-btn-outline" onClick={() => setResetMemberTarget(null)}>Cancel</button>
              <button type="button" className="bw-btn" onClick={handleAdminResetMemberPw}>Save New Password</button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

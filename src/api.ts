import type { AppSettings, AuditLog, Batch, Expense, ExpenseSummary, User } from './types';

function getHeaders(extra: Record<string, string> = {}) {
  const token = localStorage.getItem('sc_token');
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function req<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: getHeaders((options.headers as Record<string, string>) || {}),
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  setupStatus(): Promise<{ needsSetup: boolean; db_mode: string }> {
    return req('/api/auth/setup-status');
  },
  setupAdmin(payload: { name: string; email: string; password: string }): Promise<{ ok: boolean; user: User }> {
    return req('/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  changePassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean }> {
    return req('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
  login(email: string, password: string): Promise<{ user: User; token: string; db_mode: string }> {
    return req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  },
  logout(): Promise<{ ok: boolean }> {
    return req('/api/auth/logout', { method: 'POST' });
  },
  me(): Promise<{ user: User; db_mode: 'neon' | 'sqlite'; theme: 'light' | 'dark' }> {
    return req('/api/auth/me');
  },
  scanFiles(files: File[]): Promise<{
    batch: Batch;
    items: Array<{
      receipt_file_id: number;
      original_filename: string;
      mime_type: string;
      file_size: number;
      source: string;
      ai_notice: string;
      duplicate: { isDuplicate: boolean; reason: string };
      preview: {
        employee_name: string;
        expense_date: string;
        expense_time: string;
        description: string;
        category: string;
        vendor: string;
        reference_no: string;
        route_or_details: string;
        amount: number | null;
        payment_mode: string;
      };
    }>;
  }> {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    return req('/api/scan', { method: 'POST', body: fd });
  },
  getExpenses(params?: {
    batchId?: number;
    employee?: string;
    category?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
  }): Promise<{ batch: Batch; expenses: Expense[]; summary: ExpenseSummary; users: User[] }> {
    const sp = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'all') {
          sp.set(k, String(v));
        }
      });
    }
    const qs = sp.toString();
    return req(`/api/expenses${qs ? `?${qs}` : ''}`);
  },
  addExpense(payload: Record<string, unknown>): Promise<Expense> {
    return req('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  editExpense(id: number, payload: Record<string, unknown>): Promise<Expense> {
    return req(`/api/expenses/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  deleteExpense(id: number): Promise<{ ok: boolean }> {
    return req(`/api/expenses/${id}`, { method: 'DELETE' });
  },
  restoreExpense(id: number): Promise<{ ok: boolean }> {
    return req(`/api/expenses/${id}/restore`, { method: 'POST' });
  },
  getWhatsAppMessage(params: {
    mode: 'detailed' | 'summary';
    batchId?: number;
    employee?: string;
    startDate?: string;
    endDate?: string;
    sender?: string;
  }): Promise<{ text: string; count: number; batch: Batch }> {
    const sp = new URLSearchParams({ mode: params.mode });
    if (params.batchId) sp.set('batchId', String(params.batchId));
    if (params.employee && params.employee !== 'all') sp.set('employee', params.employee);
    if (params.startDate) sp.set('startDate', params.startDate);
    if (params.endDate) sp.set('endDate', params.endDate);
    if (params.sender) sp.set('sender', params.sender);
    return req(`/api/exports/whatsapp?${sp.toString()}`);
  },
  getSettings(): Promise<AppSettings> {
    return req('/api/settings');
  },
  updateSettings(payload: Record<string, unknown>): Promise<{ ok: boolean }> {
    return req('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  getHistory(): Promise<{ batches: Batch[]; deletedExpenses: Expense[]; logs: AuditLog[] }> {
    return req('/api/history');
  },
  resetBatch(archive_label: string, new_label: string): Promise<{ ok: boolean; newBatch: Batch }> {
    return req('/api/batches/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archive_label, new_label }),
    });
  },
  restoreBatch(batchId: number): Promise<{ ok: boolean; batch: Batch }> {
    return req(`/api/batches/${batchId}/restore`, { method: 'POST' });
  },
  getUsers(): Promise<User[]> {
    return req('/api/users');
  },
  createUser(payload: { name: string; short_name?: string; email: string; password: string; role: string }): Promise<User> {
    return req('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  updateUser(id: number, payload: Record<string, unknown>): Promise<User> {
    return req(`/api/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  syncMemberNames(): Promise<{ ok: boolean; synced_members: number }> {
    return req('/api/users/sync-names', { method: 'POST' });
  },
  receiptUrl(id: number, download = false): string {
    return `/api/receipts/${id}${download ? '?download=1' : ''}`;
  },
  exportUrl(kind: 'excel' | 'pdf', batchId?: number): string {
    return `/api/exports/${kind}${batchId ? `?batchId=${batchId}` : ''}`;
  },
};

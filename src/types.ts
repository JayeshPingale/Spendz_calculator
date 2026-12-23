export type ThemeMode = 'light' | 'dark';

export interface User {
  id: number;
  name: string;
  short_name: string;
  email: string;
  role: 'admin' | 'member';
  active: boolean;
  created_at?: string;
}

export interface Batch {
  id: number;
  label: string;
  is_active: boolean;
  created_by: string;
  archived_by?: string | null;
  archived_at?: string | null;
  created_at: string;
  item_count?: number;
  total_amount?: number;
}

export interface Expense {
  id: number;
  batch_id: number;
  user_id: number | null;
  employee_name: string;
  expense_date: string; // YYYY-MM-DD
  expense_time: string;
  description: string;
  category: string;
  vendor: string;
  reference_no: string;
  route_or_details: string;
  amount: number;
  payment_mode: string;
  receipt_file_id: number | null;
  receipt_filename: string | null;
  receipt_mime_type: string | null;
  receipt_file_size: number | null;
  source: string;
  is_deleted: boolean;
  deleted_by?: string | null;
  deleted_at?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface MemberSummary {
  employee_name: string;
  short_name: string;
  item_count: number;
  total_spent: number;
}

export interface DailyGroup {
  date: string;
  date_display: string;
  items: Expense[];
  daily_total: number;
}

export interface ExpenseSummary {
  grand_total: number;
  total_items: number;
  active_members: number;
  total_days: number;
  memberSummary: MemberSummary[];
  dailyGroups: DailyGroup[];
}

export interface ScanPreviewItem {
  tempId: string;
  receipt_file_id: number;
  original_filename: string;
  mime_type: string;
  file_size: number;
  source: string;
  ai_notice: string;
  duplicate: {
    isDuplicate: boolean;
    reason: string;
  };
  employee_name: string;
  expense_date: string;
  expense_time: string;
  description: string;
  category: string;
  vendor: string;
  reference_no: string;
  route_or_details: string;
  amount: string;
  payment_mode: string;
}

export interface AppSettings {
  db_mode: 'neon' | 'sqlite';
  theme: ThemeMode;
  ai_mode: 'auto' | 'direct_only';
  sender_name: string;
  report_title: string;
  gemini_key_configured: boolean;
  gemini_key_source: 'database' | 'env' | 'none';
  gemini_key_masked: string;
}

export interface AuditLog {
  id: number;
  batch_id: number | null;
  expense_id: number | null;
  action: string;
  actor_name: string;
  summary: string;
  before_json?: string | null;
  after_json?: string | null;
  created_at: string;
}

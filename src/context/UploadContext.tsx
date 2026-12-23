import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { api } from '../api';
import type { ScanPreviewItem } from '../types';
import { useAuth } from './AuthContext';

interface UploadContextValue {
  queue: ScanPreviewItem[];
  scanning: boolean;
  scanProgress: string;
  scannedDone: number;
  scannedTotal: number;
  statusMsg: string;
  errorMsg: string;
  setStatusMsg: (m: string) => void;
  setErrorMsg: (m: string) => void;
  startUpload: (fileList: FileList | File[]) => Promise<void>;
  updateItem: (tempId: string, patch: Partial<ScanPreviewItem>) => void;
  removeItem: (tempId: string) => void;
  addManualDraft: (defaultName?: string) => void;
  clearMessages: () => void;
  onExpenseSaved?: () => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);

export function UploadProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [queue, setQueue] = useState<ScanPreviewItem[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState('');
  const [scannedDone, setScannedDone] = useState(0);
  const [scannedTotal, setScannedTotal] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Track active uploads so switching routes never cancels or duplicates runs
  const runningRef = useRef(false);
  const pendingFilesRef = useRef<File[]>([]);

  const processLoop = useCallback(
    async (defaultEmployeeName: string) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setScanning(true);
      let successCount = 0;
      const failures: string[] = [];

      while (pendingFilesRef.current.length > 0) {
        const file = pendingFilesRef.current.shift()!;
        setScanProgress(`Scanning: ${file.name}`);
        try {
          const res = await api.scanFiles([file]);
          const mapped: ScanPreviewItem[] = res.items.map((it) => ({
            tempId: `${it.receipt_file_id}_${Date.now()}_${Math.random()}`,
            receipt_file_id: it.receipt_file_id,
            original_filename: it.original_filename,
            mime_type: it.mime_type,
            file_size: it.file_size,
            source: it.source,
            ai_notice: it.ai_notice,
            duplicate: it.duplicate,
            employee_name: it.preview.employee_name || defaultEmployeeName || '',
            expense_date: it.preview.expense_date || new Date().toISOString().slice(0, 10),
            expense_time: it.preview.expense_time || '',
            description: it.preview.description || it.original_filename,
            category: it.preview.category || 'Travel',
            vendor: it.preview.vendor || '',
            reference_no: it.preview.reference_no || '',
            route_or_details: it.preview.route_or_details || '',
            amount: it.preview.amount != null ? String(it.preview.amount) : '',
            payment_mode: it.preview.payment_mode || 'Cash',
          }));
          setQueue((prev) => [...prev, ...mapped]);
          successCount += mapped.length;
        } catch (err: any) {
          failures.push(`${file.name}: ${err.message}`);
        } finally {
          setScannedDone((prev) => prev + 1);
        }
      }

      runningRef.current = false;
      setScanning(false);
      setScanProgress('');

      if (successCount > 0) {
        setStatusMsg(`Scanned ${successCount} file(s). Preview & verify details below before adding.`);
      }
      if (failures.length > 0) {
        setErrorMsg(`Failed (${failures.length}): ${failures.slice(0, 3).join(' | ')}`);
      }
    },
    []
  );

  const startUpload = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (!files.length) return;
      setErrorMsg('');
      setStatusMsg('');
      if (!runningRef.current) {
        setScannedDone(0);
        setScannedTotal(files.length);
      } else {
        setScannedTotal((prev) => prev + files.length);
      }
      pendingFilesRef.current.push(...files);
      await processLoop(user?.name || '');
    },
    [processLoop, user?.name]
  );

  const updateItem = useCallback((tempId: string, patch: Partial<ScanPreviewItem>) => {
    setQueue((prev) => prev.map((q) => (q.tempId === tempId ? { ...q, ...patch } : q)));
  }, []);

  const removeItem = useCallback((tempId: string) => {
    setQueue((prev) => prev.filter((q) => q.tempId !== tempId));
  }, []);

  const addManualDraft = useCallback(
    (defaultName?: string) => {
      setQueue((prev) => [
        {
          tempId: `manual_${Date.now()}_${Math.random()}`,
          receipt_file_id: 0,
          original_filename: 'Manual Entry (No File)',
          mime_type: '',
          file_size: 0,
          source: 'manual',
          ai_notice: '',
          duplicate: { isDuplicate: false, reason: '' },
          employee_name: defaultName || user?.name || '',
          expense_date: new Date().toISOString().slice(0, 10),
          expense_time: '',
          description: '',
          category: 'Travel',
          vendor: '',
          reference_no: '',
          route_or_details: '',
          amount: '',
          payment_mode: 'Cash',
        },
        ...prev,
      ]);
    },
    [user?.name]
  );

  const clearMessages = useCallback(() => {
    setStatusMsg('');
    setErrorMsg('');
  }, []);

  return (
    <UploadContext.Provider
      value={{
        queue,
        scanning,
        scanProgress,
        scannedDone,
        scannedTotal,
        statusMsg,
        errorMsg,
        setStatusMsg,
        setErrorMsg,
        startUpload,
        updateItem,
        removeItem,
        addManualDraft,
        clearMessages,
      }}
    >
      {children}
    </UploadContext.Provider>
  );
}

export function useUpload() {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error('useUpload must be used inside UploadProvider');
  return ctx;
}

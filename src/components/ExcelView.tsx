import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { commitExcelImportRows } from '../services/rentalService';
import type {
  Booking,
  Customer,
  ExcelEntityType,
  ExcelImportPreviewResult,
  Expense,
  Payment,
  UserAccount,
  Vehicle,
} from '../types/domain';

interface Props {
  userAccount: UserAccount;
  vehicles: Vehicle[];
  customers: Customer[];
  bookings: Booking[];
  payments: Payment[];
  expenses: Expense[];
}

export function ExcelView({
  userAccount,
  vehicles,
  customers,
  bookings,
  payments,
  expenses,
}: Props) {
  const [importType, setImportType] = useState<ExcelEntityType>('vehicles');
  const [preview, setPreview] = useState<ExcelImportPreviewResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const canExcel = userAccount.role === 'owner' || userAccount.permissions?.excelImportExport;

  const downloadTemplate = async (type: ExcelEntityType) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/excel/template/${type}`);
      if (!res.ok) throw new Error('Failed to download template.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `al_makah_${type}_template.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Download failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    setFeedback(null);
    setPreview(null);

    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Data = btoa(binary);

      const vehiclesByReg: Record<string, { id: string; name: string; brand: string; model: string; dailyRate: number }> = {};
      vehicles
        .filter((v) => !v.isArchived)
        .forEach((v) => {
          vehiclesByReg[v.registrationNumber.toUpperCase()] = {
            id: v.id,
            name: v.name,
            brand: v.brand,
            model: v.model,
            dailyRate: v.dailyRate,
          };
        });

      const customersByCnic: Record<string, { id: string; fullName: string; phone: string }> = {};
      customers.forEach((c) => {
        customersByCnic[c.cnic] = { id: c.id, fullName: c.fullName, phone: c.phone };
      });

      const bookingsByCode: Record<string, { id: string; customerId: string; customerName: string }> = {};
      bookings.forEach((b) => {
        bookingsByCode[b.bookingCode.toUpperCase()] = {
          id: b.id,
          customerId: b.customerId,
          customerName: b.customerName,
        };
      });

      const res = await authFetch('/api/excel/parse', {
        method: 'POST',
        body: JSON.stringify({
          entityType: importType,
          fileName: file.name,
          base64Data,
          existingContext: {
            vehicleRegistrations: vehicles.filter((v) => !v.isArchived).map((v) => v.registrationNumber),
            customerCnics: customers.map((c) => c.cnic),
            bookingCodes: bookings.map((b) => b.bookingCode),
            receiptCodes: payments.map((p) => p.receiptCode),
            vehiclesByReg,
            customersByCnic,
            bookingsByCode,
          },
        }),
      });

      const json = (await res.json()) as { preview?: ExcelImportPreviewResult; error?: string };
      if (!res.ok || !json.preview) {
        throw new Error(json.error || 'Could not validate Excel workbook.');
      }
      setPreview(json.preview);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Excel validation failed.' });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleCommitImport = async () => {
    if (!preview) return;
    const validRows = preview.rows.filter((r) => r.status === 'valid').map((r) => r.data);
    if (validRows.length === 0) {
      setFeedback({ type: 'error', text: 'No valid non-duplicate rows available to import.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const count = await commitExcelImportRows(
        userAccount.uid,
        userAccount.email,
        preview.entityType,
        validRows,
        customers,
      );
      setFeedback({
        type: 'success',
        text: `Imported ${count} ${preview.entityType} record(s). Skipped ${preview.duplicateCount} duplicate(s) and ${preview.invalidCount} invalid row(s).`,
      });
      setPreview(null);
      setFileName('');
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Import commit failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (exportType: ExcelEntityType | 'financial_report') => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/excel/export', {
        method: 'POST',
        body: JSON.stringify({
          exportType,
          vehicles: vehicles.filter((v) => !v.isArchived),
          customers,
          bookings,
          payments,
          expenses,
        }),
      });
      if (!res.ok) throw new Error('Failed to generate Excel export.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `al_makah_${exportType}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border ${
            feedback.type === 'error'
              ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Import Section */}
      <section className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Paper-to-Digital Excel Import (.xlsx / .xls)
            </h2>
            <p className="text-xs text-slate-400">
              Download an official template, upload your records, preview validation &amp; duplicates, then commit safely.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
            {(['vehicles', 'customers', 'bookings', 'payments'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setImportType(t);
                  setPreview(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                  importType === t ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#0A1020] border border-slate-800 p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-white">1. Download {importType} template</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {importType === 'vehicles'
                  ? 'Pre-formatted with AL-MAKAH MOTORS 7-car fleet structure'
                  : `Includes valid headers and sample ${importType} row`}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => downloadTemplate(importType)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Template .xlsx
            </button>
          </div>

          <div className="rounded-xl bg-[#0A1020] border border-slate-800 p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-white">2. Upload filled Excel file</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {fileName ? `Loaded: ${fileName}` : 'Validates missing fields, CNICs & prevents duplicates'}
              </p>
            </div>
            <label
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
                canExcel
                  ? 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>{busy ? 'Reading...' : 'Select Excel File'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={!canExcel || busy}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Preview Table */}
        {preview && (
          <div className="space-y-4 pt-3 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="text-slate-200 font-semibold">
                  Preview ({preview.totalRows} rows)
                </span>
                <span className="text-emerald-400 font-mono-nums">
                  {preview.validCount} Valid
                </span>
                <span className="text-amber-400 font-mono-nums">
                  {preview.duplicateCount} Duplicate (Skipped)
                </span>
                <span className="text-rose-400 font-mono-nums">
                  {preview.invalidCount} Invalid (Skipped)
                </span>
              </div>

              <button
                type="button"
                disabled={busy || preview.validCount === 0}
                onClick={handleCommitImport}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Import {preview.validCount} Valid Record(s)
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-xl max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 sticky top-0">
                  <tr>
                    <th className="p-3 font-medium">Row</th>
                    <th className="p-3 font-medium">Validation</th>
                    <th className="p-3 font-medium">Record Summary</th>
                    <th className="p-3 font-medium">Diagnostics</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {preview.rows.map((r) => (
                    <tr key={r.rowNumber} className="hover:bg-slate-900/40">
                      <td className="p-3 font-mono-nums text-slate-400">#{r.rowNumber}</td>
                      <td className="p-3 font-semibold">
                        {r.status === 'valid' && <span className="text-emerald-400">Ready</span>}
                        {r.status === 'duplicate' && <span className="text-amber-400">Duplicate</span>}
                        {r.status === 'invalid' && <span className="text-rose-400">Invalid</span>}
                      </td>
                      <td className="p-3 text-slate-200 font-mono-nums">
                        {Object.entries(r.data)
                          .slice(0, 4)
                          .map(([k, v]) => `${k}: ${String(v)}`)
                          .join(' · ')}
                      </td>
                      <td className="p-3 text-slate-400">
                        {r.errors.length === 0 ? (
                          'Verified'
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-300">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            {r.errors.join('; ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Export Section */}
      <section className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-6 space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-white">Export Live Registers &amp; Reports (.xlsx)</h3>
          <p className="text-xs text-slate-400">
            Generate clean Excel workbooks directly from your live database records.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { id: 'vehicles', label: 'Vehicle Inventory', count: `${vehicles.filter((v) => !v.isArchived).length} cars` },
            { id: 'customers', label: 'Customer Database', count: `${customers.length} clients` },
            { id: 'bookings', label: 'Booking Records', count: `${bookings.length} bookings` },
            { id: 'payments', label: 'Payment History', count: `${payments.length} receipts` },
            { id: 'financial_report', label: 'Financial P&L Report', count: 'Multi-sheet workbook' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={busy || !canExcel}
              onClick={() => handleExport(item.id as ExcelEntityType | 'financial_report')}
              className="rounded-xl bg-[#0A1020] hover:bg-slate-900 border border-slate-800 hover:border-blue-500/40 p-4 text-left space-y-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <div className="flex items-center justify-between text-blue-400">
                <FileSpreadsheet className="w-5 h-5" />
                <Download className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">{item.label}</p>
                <p className="text-[11px] text-slate-400">{item.count}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

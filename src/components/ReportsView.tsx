import { Download, FileSpreadsheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { authFetch } from '../lib/firebase';
import { formatPKR } from '../lib/formatters';
import { generateFinancialReportPdf } from '../lib/pdfGenerator';
import type {
  Booking,
  BusinessSettings,
  Customer,
  Expense,
  FinancialSummary,
  Payment,
} from '../types/domain';

interface Props {
  bookings: Booking[];
  payments: Payment[];
  expenses: Expense[];
  customers: Customer[];
  settings: BusinessSettings;
  financialSummary: FinancialSummary | null;
}

export function ReportsView({
  bookings,
  payments,
  expenses,
  customers,
  settings,
  financialSummary,
}: Props) {
  const s = financialSummary || {
    totalRevenue: 0,
    todaysRevenue: 0,
    monthlyRevenue: 0,
    totalCashCollected: 0,
    todaysCashCollected: 0,
    monthlyCashCollected: 0,
    totalAdvancePayments: 0,
    outstandingReceivables: 0,
    totalExpenses: 0,
    monthlyExpenses: 0,
    netProfitLoss: 0,
    cashNetFlow: 0,
    monthlySeries: [],
    dailySeries: [],
    expenseByCategory: [],
    paymentMethodBreakdown: [],
  };

  const handleExcelFinancialExport = async () => {
    const res = await authFetch('/api/excel/export', {
      method: 'POST',
      body: JSON.stringify({
        exportType: 'financial_report',
        bookings,
        payments,
        expenses,
      }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AL-MAKAH_Financial_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const debtors = customers.filter((c) => c.outstandingBalance > 0);

  return (
    <div className="space-y-8">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Financial Analytics &amp; Profit / Loss Statement
          </h2>
          <p className="text-xs text-slate-400">
            Server-computed separation of Billed Revenue, Cash Collected, Receivables, Expenses, and Net Profit (PKR).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExcelFinancialExport}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export P&amp;L Excel
          </button>
          <button
            type="button"
            onClick={() => generateFinancialReportPdf(s, settings)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download PDF Report
          </button>
        </div>
      </div>

      {/* Clear Distinction Financial Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Billed Revenue (Accrual)</p>
          <p className="font-mono-nums text-2xl font-semibold text-white">{formatPKR(s.totalRevenue)}</p>
          <p className="text-xs text-slate-400">
            Today: <span className="font-mono-nums text-slate-200">{formatPKR(s.todaysRevenue)}</span> · Month:{' '}
            <span className="font-mono-nums text-slate-200">{formatPKR(s.monthlyRevenue)}</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Actual Cash Collected</p>
          <p className="font-mono-nums text-2xl font-semibold text-emerald-400">{formatPKR(s.totalCashCollected)}</p>
          <p className="text-xs text-slate-400">
            Today: <span className="font-mono-nums text-slate-200">{formatPKR(s.todaysCashCollected)}</span> · Advances:{' '}
            <span className="font-mono-nums text-slate-200">{formatPKR(s.totalAdvancePayments)}</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Outstanding Receivables (Unpaid)</p>
          <p className="font-mono-nums text-2xl font-semibold text-amber-400">{formatPKR(s.outstandingReceivables)}</p>
          <p className="text-xs text-slate-400">{debtors.length} customer(s) with open balance</p>
        </div>

        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Total Business &amp; Fleet Expenses</p>
          <p className="font-mono-nums text-2xl font-semibold text-rose-400">{formatPKR(s.totalExpenses)}</p>
          <p className="text-xs text-slate-400">
            This Month: <span className="font-mono-nums text-slate-200">{formatPKR(s.monthlyExpenses)}</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Net Profit / Loss (Revenue - Expenses)</p>
          <p
            className={`font-mono-nums text-2xl font-semibold ${
              s.netProfitLoss >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatPKR(s.netProfitLoss)}
          </p>
          <p className="text-xs text-slate-400">Accrual operating profitability</p>
        </div>

        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-1.5">
          <p className="text-xs text-slate-400">Net Cash Position (Collected - Expenses)</p>
          <p
            className={`font-mono-nums text-2xl font-semibold ${
              s.cashNetFlow >= 0 ? 'text-sky-400' : 'text-rose-400'
            }`}
          >
            {formatPKR(s.cashNetFlow)}
          </p>
          <p className="text-xs text-slate-400">Actual cash surplus / deficit in hand</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-white">Monthly Income, Expenses &amp; Net Profit</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={s.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="month" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: '10px', fontSize: '12px' }}
                  formatter={(value) => formatPKR(Number(value) || 0)}
                />
                <Bar dataKey="revenue" name="Revenue" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" name="Net Profit" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-white">Collections by Payment Channel</h3>
          <div className="space-y-3">
            {s.paymentMethodBreakdown.map((pm) => (
              <div
                key={pm.method}
                className="rounded-xl bg-[#0A1020] border border-slate-800 p-3.5 flex items-center justify-between text-xs"
              >
                <div>
                  <p className="font-medium text-white">{pm.method}</p>
                  <p className="text-slate-400">{pm.count} transaction(s)</p>
                </div>
                <p className="font-mono-nums font-semibold text-emerald-400">{formatPKR(pm.amount)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Outstanding Customer Balances Report */}
      <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-5 space-y-3">
        <h3 className="font-display text-base font-semibold text-white">Outstanding Payment Report</h3>
        {debtors.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">No outstanding customer balances.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">CNIC</th>
                  <th className="py-2.5 px-4 font-medium">Phone</th>
                  <th className="py-2.5 px-4 text-right font-medium">Billed</th>
                  <th className="py-2.5 px-4 text-right font-medium">Paid</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Outstanding Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {debtors.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 text-slate-100 font-medium">{c.fullName}</td>
                    <td className="py-2.5 px-4 font-mono-nums text-slate-300">{c.cnic}</td>
                    <td className="py-2.5 px-4 font-mono-nums text-slate-300">{c.phone}</td>
                    <td className="py-2.5 px-4 text-right font-mono-nums text-slate-200">{formatPKR(c.totalBilled)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-nums text-emerald-400">{formatPKR(c.totalPaid)}</td>
                    <td className="py-2.5 pl-4 text-right font-mono-nums text-amber-400 font-semibold">
                      {formatPKR(c.outstandingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

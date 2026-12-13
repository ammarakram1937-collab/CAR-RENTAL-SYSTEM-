import { useMemo, useState } from 'react';
import { Plus, ReceiptText, Search, X } from 'lucide-react';
import { formatDateOnly, formatPKR } from '../lib/formatters';
import { createExpenseRecord } from '../services/rentalService';
import type { Expense, ExpenseCategory, UserAccount, Vehicle } from '../types/domain';

interface Props {
  userAccount: UserAccount;
  expenses: Expense[];
  vehicles: Vehicle[];
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Vehicle Maintenance',
  'Repairs',
  'Fuel',
  'Insurance',
  'Registration',
  'Office Expenses',
  'Other',
];

export function ExpensesView({ userAccount, expenses, vehicles }: Props) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | ExpenseCategory>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'Vehicle Maintenance' as ExpenseCategory,
    amount: 0,
    expenseDate: new Date().toISOString().slice(0, 10),
    vehicleId: '',
    notes: '',
  });

  const canManage = userAccount.role === 'owner' || userAccount.permissions?.manageExpenses;
  const activeFleet = useMemo(() => vehicles.filter((v) => !v.isArchived), [vehicles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'All' && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.vehicleLabel || '').toLowerCase().includes(q)
      );
    });
  }, [expenses, search, catFilter]);

  const totals = useMemo(() => {
    const monthStr = new Date().toISOString().slice(0, 7);
    const totalAll = expenses.reduce((s, e) => s + e.amount, 0);
    const totalMonth = expenses
      .filter((e) => (e.expenseDate || '').slice(0, 7) === monthStr)
      .reduce((s, e) => s + e.amount, 0);
    return { totalAll, totalMonth };
  }, [expenses]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const matchedVehicle = activeFleet.find((v) => v.id === form.vehicleId);
      await createExpenseRecord(userAccount.uid, userAccount.email, {
        title: form.title,
        category: form.category,
        amount: Number(form.amount),
        expenseDate: form.expenseDate,
        vehicleId: matchedVehicle ? matchedVehicle.id : '',
        vehicleLabel: matchedVehicle ? `${matchedVehicle.name} (${matchedVehicle.registrationNumber})` : '',
        notes: form.notes,
      });
      setModalOpen(false);
      setForm({
        title: '',
        category: 'Vehicle Maintenance',
        amount: 0,
        expenseDate: new Date().toISOString().slice(0, 10),
        vehicleId: '',
        notes: '',
      });
      setFeedback({ type: 'success', text: 'Expense entry recorded in financial ledger.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save expense.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#0D1426] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Total Logged Expenses</p>
          <p className="font-mono-nums text-2xl font-semibold text-rose-400">{formatPKR(totals.totalAll)}</p>
        </div>
        <div className="rounded-xl bg-[#0D1426] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Current Month Expenses</p>
          <p className="font-mono-nums text-2xl font-semibold text-white">{formatPKR(totals.totalMonth)}</p>
        </div>
        <div className="rounded-xl bg-[#0D1426] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Expense Vouchers</p>
          <p className="font-mono-nums text-2xl font-semibold text-slate-200">{expenses.length}</p>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expense title, category, or vehicle..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0D1426] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'All' | ExpenseCategory)}
            className="px-3.5 py-2.5 rounded-xl bg-[#0D1426] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="All">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Record Expense
          </button>
        )}
      </div>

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

      {expenses.length === 0 ? (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-10 text-center space-y-3">
          <ReceiptText className="w-10 h-10 text-blue-400 mx-auto" />
          <h3 className="font-display text-lg font-semibold text-white">No Business Expenses Recorded</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Log vehicle maintenance, oil changes, repairs, fuel, insurance, and office overhead to calculate accurate net
            profit and loss.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0A1020] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Linked Vehicle</th>
                  <th className="py-3 px-4 text-right font-medium">Amount (PKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-900/50">
                    <td className="py-3 px-4 font-mono-nums text-slate-300">{formatDateOnly(e.expenseDate)}</td>
                    <td className="py-3 px-4">
                      <p className="text-slate-100 font-medium">{e.title}</p>
                      {e.notes && <p className="text-[11px] text-slate-400">{e.notes}</p>}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{e.category}</td>
                    <td className="py-3 px-4 text-slate-400">{e.vehicleLabel || 'General Office'}</td>
                    <td className="py-3 px-4 text-right font-mono-nums font-semibold text-rose-400">
                      {formatPKR(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg glass-elevated rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Record Expense (PKR)</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Expense Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. 5,000 km Periodic Oil & Filter Service"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Category *</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Amount (PKR) *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Expense Date *</label>
                  <input
                    required
                    type="date"
                    value={form.expenseDate}
                    onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Assign to Vehicle (Optional)</label>
                  <select
                    value={form.vehicleId}
                    onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">General Office Expense</option>
                    {activeFleet.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.registrationNumber})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Notes / Vendor</label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Workshop name, invoice number..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Edit3, Eye, Search, Users, X } from 'lucide-react';
import {
  formatCnicInput,
  formatDateTime,
  formatPKR,
  getBookingStatusTextClass,
  isValidCnic,
} from '../lib/formatters';
import { updateCustomer } from '../services/rentalService';
import type { Booking, Customer, Payment, UserAccount } from '../types/domain';

interface Props {
  userAccount: UserAccount;
  customers: Customer[];
  bookings: Booking[];
  payments: Payment[];
}

export function CustomersView({ userAccount, customers, bookings, payments }: Props) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    cnic: '',
    phone: '',
    address: '',
    notes: '',
  });

  const canManage = userAccount.role === 'owner' || userAccount.permissions?.manageCustomers;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.cnic.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q),
    );
  }, [customers, search]);

  const openEdit = (c: Customer) => {
    setEditingCustomer(c);
    setForm({
      fullName: c.fullName,
      cnic: c.cnic,
      phone: c.phone,
      address: c.address || '',
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!isValidCnic(form.cnic)) {
      setFeedback({ type: 'error', text: 'CNIC must follow Pakistani 13-digit format: XXXXX-XXXXXXX-X' });
      return;
    }

    if (!editingCustomer) return;

    setBusy(true);
    try {
      await updateCustomer(userAccount.uid, userAccount.email, editingCustomer, form, customers);
      setFeedback({ type: 'success', text: `Updated customer ${form.fullName}.` });
      setModalOpen(false);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save customer.' });
    } finally {
      setBusy(false);
    }
  };

  const detailBookings = useMemo(() => {
    if (!detailCustomer) return [];
    return bookings.filter((b) => b.customerId === detailCustomer.id);
  }, [detailCustomer, bookings]);

  const detailPayments = useMemo(() => {
    if (!detailCustomer) return [];
    return payments.filter((p) => p.customerId === detailCustomer.id);
  }, [detailCustomer, payments]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by full name, CNIC, or phone..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0D1426] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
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

      {customers.length === 0 ? (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-10 text-center space-y-3">
          <Users className="w-10 h-10 text-blue-400 mx-auto" />
          <h3 className="font-display text-lg font-semibold text-white">No Registered Customers</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Register walk-in customers here or directly inside the New Booking desk. CNIC duplication is automatically
            prevented.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0A1020] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">CNIC</th>
                  <th className="py-3 px-4 font-medium">Phone</th>
                  <th className="py-3 px-4 text-right font-medium">Bookings</th>
                  <th className="py-3 px-4 text-right font-medium">Total Paid</th>
                  <th className="py-3 px-4 text-right font-medium">Outstanding</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-900/50">
                    <td className="py-3 px-4">
                      <p className="text-slate-100 font-medium">{c.fullName}</p>
                      {c.address && <p className="text-[11px] text-slate-400 truncate max-w-[220px]">{c.address}</p>}
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-slate-300">{c.cnic}</td>
                    <td className="py-3 px-4 font-mono-nums text-slate-300">{c.phone}</td>
                    <td className="py-3 px-4 text-right font-mono-nums text-slate-200">{c.totalBookings}</td>
                    <td className="py-3 px-4 text-right font-mono-nums text-emerald-400">{formatPKR(c.totalPaid)}</td>
                    <td
                      className={`py-3 px-4 text-right font-mono-nums font-semibold ${
                        c.outstandingBalance > 0 ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    >
                      {formatPKR(c.outstandingBalance)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailCustomer(c)}
                          className="p-1.5 rounded-lg text-blue-400 hover:bg-slate-800 cursor-pointer"
                          title="View booking & payment history"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            title="Edit customer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {modalOpen && editingCustomer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg glass-elevated rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                {`Edit ${editingCustomer.fullName}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Full Name *</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="e.g. Tariq Mehmood"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">CNIC Number *</label>
                  <input
                    required
                    value={form.cnic}
                    onChange={(e) => setForm({ ...form, cnic: formatCnicInput(e.target.value) })}
                    placeholder="35202-4451234-1"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Phone Number *</label>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="0300-1234567"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Address (Optional)</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="House, Street, Sector / Block, City"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Reference, corporate company, license details..."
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
                  {busy ? 'Saving...' : 'Update Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer History Modal */}
      {detailCustomer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl glass-elevated rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">{detailCustomer.fullName}</h3>
                <p className="text-xs text-slate-400 font-mono-nums">
                  CNIC: {detailCustomer.cnic} · Phone: {detailCustomer.phone}
                </p>
                {detailCustomer.address && <p className="text-xs text-slate-400 mt-0.5">{detailCustomer.address}</p>}
              </div>
              <button
                type="button"
                onClick={() => setDetailCustomer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
                <p className="text-xs text-slate-400">Total Billed</p>
                <p className="font-mono-nums text-base font-semibold text-white">{formatPKR(detailCustomer.totalBilled)}</p>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
                <p className="text-xs text-slate-400">Total Paid</p>
                <p className="font-mono-nums text-base font-semibold text-emerald-400">{formatPKR(detailCustomer.totalPaid)}</p>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
                <p className="text-xs text-slate-400">Outstanding Balance</p>
                <p className="font-mono-nums text-base font-semibold text-amber-400">
                  {formatPKR(detailCustomer.outstandingBalance)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-300">Booking History</h4>
              {detailBookings.length === 0 ? (
                <p className="text-xs text-slate-500">No bookings recorded.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/80 text-slate-400">
                      <tr>
                        <th className="p-2.5 font-medium">Booking ID</th>
                        <th className="p-2.5 font-medium">Vehicle</th>
                        <th className="p-2.5 font-medium">Status</th>
                        <th className="p-2.5 text-right font-medium">Total</th>
                        <th className="p-2.5 text-right font-medium">Remaining</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {detailBookings.map((b) => (
                        <tr key={b.id}>
                          <td className="p-2.5 font-mono-nums text-slate-200">{b.bookingCode}</td>
                          <td className="p-2.5 text-slate-300">{b.vehicleName} ({b.vehicleRegistration})</td>
                          <td className={`p-2.5 font-medium ${getBookingStatusTextClass(b.status)}`}>{b.status}</td>
                          <td className="p-2.5 text-right font-mono-nums text-white">{formatPKR(b.totalCharges)}</td>
                          <td className="p-2.5 text-right font-mono-nums text-amber-400">{formatPKR(b.remainingBalance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-300">Payment History</h4>
              {detailPayments.length === 0 ? (
                <p className="text-xs text-slate-500">No payments recorded.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/80 text-slate-400">
                      <tr>
                        <th className="p-2.5 font-medium">Receipt</th>
                        <th className="p-2.5 font-medium">Booking</th>
                        <th className="p-2.5 font-medium">Method · Type</th>
                        <th className="p-2.5 font-medium">Date</th>
                        <th className="p-2.5 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {detailPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="p-2.5 font-mono-nums text-slate-200">{p.receiptCode}</td>
                          <td className="p-2.5 font-mono-nums text-slate-300">{p.bookingCode}</td>
                          <td className="p-2.5 text-slate-300">{p.paymentMethod} · {p.paymentType}</td>
                          <td className="p-2.5 text-slate-400">{formatDateTime(p.paidAt)}</td>
                          <td className="p-2.5 text-right font-mono-nums text-emerald-400">{formatPKR(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

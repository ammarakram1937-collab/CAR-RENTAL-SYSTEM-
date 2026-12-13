import { useMemo, useState } from 'react';
import { CreditCard, Download, Plus, Search, X } from 'lucide-react';
import { formatDateTime, formatPKR, getSafeInputDateTime } from '../lib/formatters';
import { generatePaymentReceiptPdf } from '../lib/pdfGenerator';
import { recordAdditionalPayment } from '../services/rentalService';
import type {
  Booking,
  BusinessSettings,
  Payment,
  PaymentMethod,
  UserAccount,
} from '../types/domain';

interface Props {
  userAccount: UserAccount;
  bookings: Booking[];
  payments: Payment[];
  settings: BusinessSettings;
}

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'];

export function PaymentsView({ userAccount, bookings, payments, settings }: Props) {
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'All' | PaymentMethod>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [amount, setAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paymentType, setPaymentType] = useState<'Additional' | 'Final'>('Additional');
  const [paidAt, setPaidAt] = useState(getSafeInputDateTime(new Date()));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const canRecord = userAccount.role === 'owner' || userAccount.permissions?.recordPayments;

  const unpaidBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'Cancelled' && b.remainingBalance > 0),
    [bookings],
  );

  const selectedBooking = useMemo(
    () => unpaidBookings.find((b) => b.id === selectedBookingId) || null,
    [unpaidBookings, selectedBookingId],
  );

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'All' && p.paymentMethod !== methodFilter) return false;
      if (!q) return true;
      return (
        p.receiptCode.toLowerCase().includes(q) ||
        p.bookingCode.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q)
      );
    });
  }, [payments, search, methodFilter]);

  const totals = useMemo(() => {
    const totalCollected = payments.reduce((s, p) => s + p.amount, 0);
    const totalRemaining = bookings
      .filter((b) => b.status !== 'Cancelled')
      .reduce((s, b) => s + Math.max(0, b.remainingBalance), 0);
    return { totalCollected, totalRemaining };
  }, [payments, bookings]);

  const openModalForBooking = (booking?: Booking) => {
    const target = booking || unpaidBookings[0];
    setSelectedBookingId(target ? target.id : '');
    setAmount(target ? target.remainingBalance : 0);
    setPaymentType(target && target.remainingBalance > 0 ? 'Final' : 'Additional');
    setPaidAt(getSafeInputDateTime(new Date()));
    setNotes('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await recordAdditionalPayment(userAccount.uid, userAccount.email, selectedBooking, {
        amount,
        paymentMethod,
        paymentType,
        notes,
        paidAt,
      });
      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: `Payment receipt ${res.receiptCode} (${formatPKR(amount)}) recorded for ${selectedBooking.bookingCode}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to record payment.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#0D1426] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Total Collected (All Methods)</p>
          <p className="font-mono-nums text-2xl font-semibold text-emerald-400">{formatPKR(totals.totalCollected)}</p>
        </div>
        <div className="rounded-xl bg-[#0D1426] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Unpaid / Outstanding Receivables</p>
          <p className="font-mono-nums text-2xl font-semibold text-amber-400">{formatPKR(totals.totalRemaining)}</p>
        </div>
        <div className="rounded-xl bg-[#0D1426] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Immutable Receipts Issued</p>
          <p className="font-mono-nums text-2xl font-semibold text-white">{payments.length}</p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search receipt code, booking ID, or customer..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0D1426] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1426] border border-slate-800">
            {(['All', ...PAYMENT_METHODS] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethodFilter(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                  methodFilter === m ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {canRecord && (
          <button
            type="button"
            disabled={unpaidBookings.length === 0}
            onClick={() => openModalForBooking()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Record Payment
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

      {/* Unpaid Bookings Queue */}
      {unpaidBookings.length > 0 && (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Bookings with Pending Balances</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {unpaidBookings.slice(0, 6).map((b) => (
              <div
                key={b.id}
                className="rounded-xl bg-[#0A1020] border border-slate-800 p-3.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono-nums font-semibold text-white">
                    {b.bookingCode} · {b.customerName}
                  </p>
                  <p className="text-slate-400 truncate">
                    Paid {formatPKR(b.totalPaid)} of {formatPKR(b.totalCharges)}
                  </p>
                  <p className="font-mono-nums text-amber-400 font-semibold mt-0.5">
                    Due: {formatPKR(b.remainingBalance)}
                  </p>
                </div>
                {canRecord && (
                  <button
                    type="button"
                    onClick={() => openModalForBooking(b)}
                    className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 font-medium cursor-pointer shrink-0"
                  >
                    Collect
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ledger Table */}
      {payments.length === 0 ? (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-10 text-center space-y-3">
          <CreditCard className="w-10 h-10 text-blue-400 mx-auto" />
          <h3 className="font-display text-lg font-semibold text-white">No Payment Records Yet</h3>
          <p className="text-xs text-slate-400">
            Advance, additional, and final payments recorded through bookings or this desk appear here permanently.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0A1020] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Receipt ID</th>
                  <th className="py-3 px-4 font-medium">Booking ID</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Method</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Paid At</th>
                  <th className="py-3 px-4 text-right font-medium">Amount (PKR)</th>
                  <th className="py-3 px-4 text-right font-medium">Receipt PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredPayments.map((p) => {
                  const bkg = bookings.find((b) => b.id === p.bookingId);
                  return (
                    <tr key={p.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-mono-nums font-semibold text-white">{p.receiptCode}</td>
                      <td className="py-3 px-4 font-mono-nums text-blue-400">{p.bookingCode}</td>
                      <td className="py-3 px-4 text-slate-200">{p.customerName}</td>
                      <td className="py-3 px-4 text-slate-300">{p.paymentMethod}</td>
                      <td className="py-3 px-4 text-slate-300">{p.paymentType}</td>
                      <td className="py-3 px-4 font-mono-nums text-slate-400">{formatDateTime(p.paidAt)}</td>
                      <td className="py-3 px-4 text-right font-mono-nums font-semibold text-emerald-400">
                        {formatPKR(p.amount)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => generatePaymentReceiptPdf(p, bkg, settings)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          PDF
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg glass-elevated rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Record Booking Payment</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Linked Booking *</label>
                <select
                  required
                  value={selectedBookingId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedBookingId(id);
                    const b = unpaidBookings.find((x) => x.id === id);
                    if (b) setAmount(b.remainingBalance);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                >
                  {unpaidBookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bookingCode} — {b.customerName} (Due: {formatPKR(b.remainingBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Amount (PKR) *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={selectedBooking?.remainingBalance || undefined}
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Payment Method *</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Payment Type</label>
                  <select
                    value={paymentType}
                    onChange={(e) => setPaymentType(e.target.value as 'Additional' | 'Final')}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="Additional">Additional Payment</option>
                    <option value="Final">Final Settlement</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Payment Date &amp; Time</label>
                  <input
                    required
                    type="datetime-local"
                    value={paidAt}
                    onChange={(e) => setPaidAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Notes / Transaction Reference</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="JazzCash TID, bank IBAN ref, or desk note..."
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
                  {busy ? 'Recording...' : 'Save Payment Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

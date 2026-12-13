import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatDateTime, formatPKR } from '../lib/formatters';
import { parseReservationPickupDateTime } from '../lib/reservationReminders';
import { updateBookingAgreementTransaction } from '../services/rentalService';
import type {
  Booking,
  BookingExtensionResult,
  Payment,
  PaymentMethod,
  UserAccount,
} from '../types/domain';

interface Props {
  booking: Booking | null;
  payments: Payment[];
  existingBookings: Booking[];
  userAccount: UserAccount;
  onClose: () => void;
  onUpdated: (result: { updatedBooking: Booking; newPayment?: Payment }) => void;
}

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'];

function splitDateTimeParts(iso: string): { date: string; time: string } {
  const parsed = parseReservationPickupDateTime(iso);
  if (!parsed) {
    const [d = '', t = '10:00'] = (iso || '').split('T');
    return { date: d.slice(0, 10), time: t.slice(0, 5) || '10:00' };
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`,
    time: `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`,
  };
}

function addTwelveHourPeriodsToDateTime(iso: string, periods: number): { date: string; time: string } {
  const base = parseReservationPickupDateTime(iso) || new Date();
  const next = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    base.getHours() + Math.max(0, periods) * 12,
    base.getMinutes(),
    0,
    0,
  );
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`,
    time: `${pad(next.getHours())}:${pad(next.getMinutes())}`,
  };
}

export function UpdateAgreementModal({
  booking,
  payments,
  existingBookings,
  userAccount,
  onClose,
  onUpdated,
}: Props) {
  const [revisedDate, setRevisedDate] = useState('');
  const [revisedTime, setRevisedTime] = useState('10:00');
  const [additionalDays, setAdditionalDays] = useState(0);
  const [additionalExtraCharges, setAdditionalExtraCharges] = useState(0);
  const [additionalExtraChargesReason, setAdditionalExtraChargesReason] = useState('');
  const [paymentMode, setPaymentMode] = useState<'later' | 'now'>('later');
  const [additionalPaymentAmount, setAdditionalPaymentAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [extensionNotes, setExtensionNotes] = useState('');

  const [extension, setExtension] = useState<BookingExtensionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const historicalPayments = useMemo(() => {
    if (!booking) return [];
    return payments.filter((p) => p.bookingId === booking.id);
  }, [booking, payments]);

  useEffect(() => {
    if (!booking) return;
    const parts = splitDateTimeParts(booking.expectedReturnDateTime);
    setRevisedDate(parts.date);
    setRevisedTime(parts.time);
    setAdditionalDays(0);
    setAdditionalExtraCharges(0);
    setAdditionalExtraChargesReason('');
    setPaymentMode('later');
    setAdditionalPaymentAmount(0);
    setPaymentMethod(booking.paymentMethod);
    setExtensionNotes('');
    setExtension(null);
    setError(null);
  }, [booking]);

  const revisedExpectedReturnDateTime = useMemo(() => {
    if (!revisedDate) return '';
    return `${revisedDate}T${revisedTime || '00:00'}`;
  }, [revisedDate, revisedTime]);

  const effectiveAdditionalPayment = paymentMode === 'now' ? Math.max(0, Number(additionalPaymentAmount) || 0) : 0;

  // Keep Additional 12-Hour Periods synced whenever owner changes Revised Return Date or Time
  const syncAdditionalDaysFromDates = (nextDate: string, nextTime: string) => {
    if (!booking || !nextDate) return;
    const start = parseReservationPickupDateTime(booking.startDateTime);
    const origEnd = parseReservationPickupDateTime(booking.expectedReturnDateTime);
    const rev = parseReservationPickupDateTime(`${nextDate}T${nextTime || '00:00'}`);
    if (!start || !origEnd || !rev) return;
    const origDiffMs = origEnd.getTime() - start.getTime();
    const revDiffMs = rev.getTime() - start.getTime();
    if (revDiffMs <= origDiffMs || origDiffMs <= 0) {
      setAdditionalDays(0);
      return;
    }
    const twelveHourMs = 1000 * 60 * 60 * 12;
    const origBlocks = Math.max(1, Math.ceil(origDiffMs / twelveHourMs));
    const revBlocks = Math.max(1, Math.ceil(revDiffMs / twelveHourMs));
    setAdditionalDays(Math.max(0, revBlocks - origBlocks));
  };

  // Authoritative server-side calculation & conflict check
  useEffect(() => {
    if (!booking || !revisedExpectedReturnDateTime) {
      setExtension(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await authFetch('/api/calculations/booking-extension', {
          method: 'POST',
          body: JSON.stringify({
            bookingId: booking.id,
            vehicleId: booking.vehicleId,
            startDateTime: booking.startDateTime,
            originalExpectedReturnDateTime: booking.expectedReturnDateTime,
            revisedExpectedReturnDateTime,
            originalBillableDays: booking.billableDays,
            dailyRate: booking.dailyRate,
            originalBaseCharges: booking.baseCharges,
            discountAmount: booking.discountAmount,
            discountReason: booking.discountReason,
            existingExtraCharges: booking.extraCharges,
            existingExtraChargesReason: booking.extraChargesReason,
            additionalExtraCharges: Number(additionalExtraCharges) || 0,
            additionalExtraChargesReason,
            currentTotalPaid: booking.totalPaid,
            additionalPaymentAmount: effectiveAdditionalPayment,
            existingBookings: existingBookings.map((b) => ({
              id: b.id,
              bookingCode: b.bookingCode,
              vehicleId: b.vehicleId,
              startDateTime: b.startDateTime,
              expectedReturnDateTime: b.expectedReturnDateTime,
              status: b.status,
            })),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { extension: BookingExtensionResult };
          setExtension(data.extension);
        }
      } catch (err) {
        console.error('Agreement extension calculation error:', err);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [
    booking,
    revisedExpectedReturnDateTime,
    additionalExtraCharges,
    additionalExtraChargesReason,
    effectiveAdditionalPayment,
    existingBookings,
  ]);

  if (!booking) return null;

  const handleAdditionalDaysChange = (rawVal: string) => {
    const periods = Math.max(0, Math.floor(Number(rawVal) || 0));
    setAdditionalDays(periods);
    const nextParts = addTwelveHourPeriodsToDateTime(booking.expectedReturnDateTime, periods);
    setRevisedDate(nextParts.date);
    setRevisedTime(nextParts.time);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!revisedExpectedReturnDateTime) {
      setError('Please select a revised expected return date and time.');
      return;
    }
    if (extension?.hasOverlap) {
      setError(
        `Revised rental period conflicts with existing reservation ${extension.conflictingBookingCode}.`,
      );
      return;
    }
    if (extension && !extension.isValid) {
      setError(extension.error || 'Please check the revised dates and amounts.');
      return;
    }

    setBusy(true);
    try {
      const result = await updateBookingAgreementTransaction(
        userAccount.uid,
        userAccount.email,
        booking,
        {
          revisedExpectedReturnDateTime,
          additionalExtraCharges: Number(additionalExtraCharges) || 0,
          additionalExtraChargesReason,
          additionalPaymentAmount: effectiveAdditionalPayment,
          paymentMethod,
          extensionNotes,
          existingBookings,
        },
      );
      onUpdated(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update rental agreement.');
    } finally {
      setBusy(false);
    }
  };

  const previewAdditionalCharges = extension?.additionalRentalCharges ?? 0;
  const previewAdditionalExtra = Number(additionalExtraCharges) || 0;
  const previewTotalCharges = extension?.updatedTotalCharges ?? booking.totalCharges;
  const previewTotalPaid = extension?.updatedTotalPaid ?? booking.totalPaid + effectiveAdditionalPayment;
  const previewRemaining =
    extension?.updatedRemainingBalance ?? Math.max(0, previewTotalCharges - previewTotalPaid);
  const previewPaymentStatus =
    extension?.paymentStatus ??
    (previewRemaining === 0 ? 'Paid in Full' : previewTotalPaid > 0 ? 'Partially Paid' : 'Unpaid');

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl glass-elevated rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-xl font-semibold text-white">
              Update Rental Agreement · {booking.bookingCode}
            </h3>
            <p className="text-xs text-slate-400">
              Extend rental duration, check reservation conflicts, and preserve existing booking &amp; payment records
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Original Agreement Reference */}
        <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
            <h4 className="text-xs font-semibold text-blue-400">Original Booking &amp; Agreement Reference</h4>
            <span className="text-[11px] font-mono-nums text-slate-400">
              Booking ID: {booking.bookingCode} · Status: {booking.status}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <p className="text-slate-400">Customer</p>
              <p className="text-white font-medium">{booking.customerName}</p>
              <p className="text-slate-400 font-mono-nums text-[11px]">{booking.customerPhone}</p>
            </div>
            <div>
              <p className="text-slate-400">Vehicle &amp; 12h Rate</p>
              <p className="text-white font-medium">
                {booking.vehicleName} ({booking.vehicleRegistration})
              </p>
              <p className="text-slate-400 font-mono-nums text-[11px]">{formatPKR(booking.dailyRate)} / 12h</p>
            </div>
            <div>
              <p className="text-slate-400">Original Rental Period</p>
              <p className="text-slate-200 font-mono-nums text-[11px]">
                Start: {formatDateTime(booking.startDateTime)}
              </p>
              <p className="text-slate-200 font-mono-nums text-[11px]">
                Return: {formatDateTime(booking.expectedReturnDateTime)}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Original Totals ({booking.billableDays} × 12h period(s))</p>
              <p className="text-white font-mono-nums font-medium">Total: {formatPKR(booking.totalCharges)}</p>
              <p className="text-emerald-400 font-mono-nums text-[11px]">
                Paid: {formatPKR(booking.totalPaid)} · Due: {formatPKR(booking.remainingBalance)}
              </p>
            </div>
          </div>

          {historicalPayments.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80">
              <p className="text-[11px] text-slate-400 mb-1">Recorded Payment History (Preserved)</p>
              <div className="flex flex-wrap gap-2">
                {historicalPayments.map((p) => (
                  <span
                    key={p.id}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 font-mono-nums"
                  >
                    {p.receiptCode} · {formatPKR(p.amount)} ({p.paymentType} · {p.paymentMethod})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            {/* Revised Schedule & Duration */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-blue-400">1. Revised Return Schedule &amp; Extension</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Additional 12-Hour Periods</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={additionalDays}
                    onChange={(e) => handleAdditionalDaysChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Revised Expected Return Date *</label>
                  <input
                    type="date"
                    required
                    value={revisedDate}
                    onChange={(e) => {
                      setRevisedDate(e.target.value);
                      syncAdditionalDaysFromDates(e.target.value, revisedTime);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Revised Expected Return Time *</label>
                  <input
                    type="time"
                    required
                    value={revisedTime}
                    onChange={(e) => {
                      setRevisedTime(e.target.value);
                      syncAdditionalDaysFromDates(revisedDate, e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {extension?.hasOverlap && (
                <div className="rounded-xl bg-rose-950/60 border border-rose-500/50 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                  <span>
                    Reservation Conflict: Vehicle {booking.vehicleRegistration} has an upcoming reservation (
                    {extension.conflictingBookingCode}) during this extended period. Choose a different return date/time.
                  </span>
                </div>
              )}

              {extension && !extension.isValid && extension.error && (
                <div className="rounded-xl bg-amber-950/50 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200">
                  {extension.error}
                </div>
              )}
            </div>

            {/* Additional Charges & Payment */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <h4 className="text-xs font-semibold text-blue-400">2. Additional Charges &amp; Payment Settlement</h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Additional Rental Charges (Auto PKR)</label>
                  <input
                    type="text"
                    readOnly
                    value={formatPKR(previewAdditionalCharges)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-emerald-300 font-mono-nums cursor-default"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Optional Extra Fee (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={additionalExtraCharges}
                    onChange={(e) => setAdditionalExtraCharges(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>

                {previewAdditionalExtra > 0 && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-300 mb-1">Reason for Optional Extra Fee *</label>
                    <input
                      required
                      value={additionalExtraChargesReason}
                      onChange={(e) => setAdditionalExtraChargesReason(e.target.value)}
                      placeholder="e.g., Out-of-city extension permit / delivery fee"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Additional Payment Settlement</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as 'later' | 'now';
                      setPaymentMode(nextMode);
                      if (nextMode === 'later') {
                        setAdditionalPaymentAmount(0);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="later">Settle Upon Return (Keep Unpaid in Balance)</option>
                    <option value="now">Pay Additional Amount Immediately</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    disabled={paymentMode === 'later'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Additional Payment Amount (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={paymentMode === 'later'}
                    value={paymentMode === 'later' ? 0 : additionalPaymentAmount}
                    onChange={(e) => setAdditionalPaymentAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500 disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Payment Status</label>
                  <input
                    type="text"
                    readOnly
                    value={previewPaymentStatus}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-100 font-medium cursor-default"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-300 mb-1">Extension Notes (Optional)</label>
                  <input
                    value={extensionNotes}
                    onChange={(e) => setExtensionNotes(e.target.value)}
                    placeholder="Customer confirmed extended return schedule..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Live Calculation Summary */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-[#0A1020] border border-slate-800 p-5 space-y-4 sticky top-0">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h4 className="font-display text-base font-semibold text-white">Updated Agreement Summary</h4>
                  <p className="text-[11px] text-slate-400">Same Booking ID · {booking.bookingCode}</p>
                </div>
                <span className="text-xs font-mono-nums text-blue-400">
                  {formatPKR(booking.dailyRate)}/12h
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Revised Return</span>
                  <span className="font-mono-nums text-white">
                    {revisedExpectedReturnDateTime ? formatDateTime(revisedExpectedReturnDateTime) : '—'}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Additional Rental Duration</span>
                  <span className="font-mono-nums text-violet-300 font-medium">
                    +{extension?.additionalDays ?? additionalDays} × 12h (Total {extension?.updatedBillableDays ?? booking.billableDays} × 12h)
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Original Rental Charges</span>
                  <span className="font-mono-nums text-white">{formatPKR(booking.totalCharges)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Additional Rental Charges</span>
                  <span className="font-mono-nums text-amber-300">+ {formatPKR(previewAdditionalCharges)}</span>
                </div>
                {previewAdditionalExtra > 0 && (
                  <div className="flex justify-between text-slate-300">
                    <span>Optional Extra Fee</span>
                    <span className="font-mono-nums text-amber-300">+ {formatPKR(previewAdditionalExtra)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold text-white pt-2 border-t border-slate-800">
                  <span>Updated Total Rental Charges</span>
                  <span className="font-mono-nums text-blue-400">{formatPKR(previewTotalCharges)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Previous Payments</span>
                  <span className="font-mono-nums text-emerald-400">{formatPKR(booking.totalPaid)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>New Additional Payment</span>
                  <span className="font-mono-nums text-emerald-400">+ {formatPKR(effectiveAdditionalPayment)}</span>
                </div>
                <div className="flex justify-between text-slate-200 font-medium">
                  <span>Total Amount Paid</span>
                  <span className="font-mono-nums text-emerald-400">{formatPKR(previewTotalPaid)}</span>
                </div>
                <div className="flex justify-between text-sm font-semibold pt-2 border-t border-slate-800">
                  <span className="text-slate-200">Remaining Balance</span>
                  <span className="font-mono-nums text-amber-400">{formatPKR(previewRemaining)}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Payment Status</span>
                  <span className="text-slate-200 font-medium">{previewPaymentStatus}</span>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="submit"
                  disabled={busy || Boolean(extension?.hasOverlap) || Boolean(extension && !extension.isValid)}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-4 h-4" />
                  {busy ? 'Updating Agreement...' : 'Confirm Update & Print Agreement'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

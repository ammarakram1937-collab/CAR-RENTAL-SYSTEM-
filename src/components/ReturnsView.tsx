import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, RotateCcw, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  formatDateTime,
  formatPKR,
  getSafeInputDateTime,
} from '../lib/formatters';
import { processVehicleReturnTransaction } from '../services/rentalService';
import type {
  Booking,
  BusinessSettings,
  PaymentMethod,
  ReturnSettlementResult,
  UserAccount,
  VehicleCondition,
  VehicleReturn,
} from '../types/domain';

interface Props {
  userAccount: UserAccount;
  bookings: Booking[];
  returns: VehicleReturn[];
  settings: BusinessSettings;
}

const CONDITIONS: VehicleCondition[] = ['Excellent', 'Good', 'Minor Scratches', 'Needs Maintenance'];
const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'];

export function ReturnsView({ userAccount, bookings, returns, settings }: Props) {
  const [inspectBooking, setInspectBooking] = useState<Booking | null>(null);
  const [actualReturnDateTime, setActualReturnDateTime] = useState(getSafeInputDateTime(new Date()));
  const [damageOrExtraFee, setDamageOrExtraFee] = useState(0);
  const [damageNotes, setDamageNotes] = useState('');
  const [vehicleCondition, setVehicleCondition] = useState<VehicleCondition>('Good');
  const [postReturnStatus, setPostReturnStatus] = useState<'Available' | 'Under Maintenance'>('Available');
  const [finalPaymentCollected, setFinalPaymentCollected] = useState(0);
  const [finalPaymentMethod, setFinalPaymentMethod] = useState<PaymentMethod>('Cash');
  const [settlement, setSettlement] = useState<ReturnSettlementResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const canReturn = userAccount.role === 'owner' || userAccount.permissions?.processReturns;

  const expectedReturns = useMemo(() => {
    return bookings
      .filter((b) => b.status === 'Active' || b.status === 'Reserved')
      .sort((a, b) => new Date(a.expectedReturnDateTime).getTime() - new Date(b.expectedReturnDateTime).getTime());
  }, [bookings]);

  const openReturnModal = (b: Booking) => {
    setInspectBooking(b);
    setActualReturnDateTime(getSafeInputDateTime(new Date()));
    setDamageOrExtraFee(0);
    setDamageNotes('');
    setVehicleCondition('Good');
    setPostReturnStatus('Available');
    setFinalPaymentCollected(b.remainingBalance);
    setFinalPaymentMethod(b.paymentMethod);
  };

  useEffect(() => {
    if (!inspectBooking) {
      setSettlement(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await authFetch('/api/calculations/return', {
          method: 'POST',
          body: JSON.stringify({
            expectedReturnDateTime: inspectBooking.expectedReturnDateTime,
            actualReturnDateTime,
            dailyRate: inspectBooking.dailyRate,
            currentTotalCharges: inspectBooking.totalCharges,
            currentTotalPaid: inspectBooking.totalPaid,
            damageOrExtraFee: Number(damageOrExtraFee) || 0,
            finalPaymentCollected: Number(finalPaymentCollected) || 0,
            lateReturnGraceMinutes: settings.lateReturnGraceMinutes,
            lateFeeMode: settings.lateFeeMode,
            lateHourlyRatePercent: settings.lateHourlyRatePercent,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as { settlement: ReturnSettlementResult };
          setSettlement(json.settlement);
        }
      } catch (err) {
        console.error('Return calculation error:', err);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [
    inspectBooking,
    actualReturnDateTime,
    damageOrExtraFee,
    finalPaymentCollected,
    settings,
  ]);

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectBooking) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await processVehicleReturnTransaction(
        userAccount.uid,
        userAccount.email,
        inspectBooking,
        settings,
        {
          actualReturnDateTime,
          damageOrExtraFee: Number(damageOrExtraFee) || 0,
          damageNotes,
          vehicleCondition,
          postReturnStatus,
          finalPaymentCollected: Number(finalPaymentCollected) || 0,
          finalPaymentMethod,
        },
      );
      setInspectBooking(null);
      setFeedback({
        type: 'success',
        text: `Vehicle ${inspectBooking.vehicleRegistration} returned and set to ${postReturnStatus}${
          res.receiptCode ? ` (Final Receipt ${res.receiptCode})` : ''
        }.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to complete return.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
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

      {/* Expected & Overdue Returns Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Expected Vehicle Returns</h2>
            <p className="text-xs text-slate-400">
              Late return policy: {settings.lateReturnGraceMinutes} min grace ·{' '}
              {settings.lateFeeMode === 'daily'
                ? 'Full daily rate per late day'
                : `${settings.lateHourlyRatePercent}% of daily rate per late hour`}
            </p>
          </div>
        </div>

        {expectedReturns.length === 0 ? (
          <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-8 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
            <p className="text-sm font-medium text-white">All Vehicles Returned</p>
            <p className="text-xs text-slate-400">No active or reserved rentals are awaiting return inspection.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {expectedReturns.map((b) => {
              const isOverdue = new Date(b.expectedReturnDateTime) < new Date();
              return (
                <div
                  key={b.id}
                  className={`rounded-2xl bg-[#0D1426] border p-5 space-y-3 ${
                    isOverdue ? 'border-rose-500/40' : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono-nums text-xs text-blue-400 font-semibold">{b.bookingCode}</p>
                      <h3 className="font-display text-base font-semibold text-white">{b.vehicleName}</h3>
                      <p className="text-xs font-mono-nums text-slate-400">{b.vehicleRegistration}</p>
                    </div>
                    <span className={`text-xs font-semibold ${isOverdue ? 'text-rose-400' : 'text-sky-400'}`}>
                      {isOverdue ? 'Overdue' : b.status}
                    </span>
                  </div>

                  <div className="text-xs space-y-1 text-slate-300 border-t border-slate-800/80 pt-3">
                    <p>Customer: {b.customerName}</p>
                    <p className="font-mono-nums">Phone: {b.customerPhone}</p>
                    <p className={isOverdue ? 'text-rose-300 font-mono-nums' : 'text-slate-400 font-mono-nums'}>
                      Expected: {formatDateTime(b.expectedReturnDateTime)}
                    </p>
                    <p className="font-mono-nums text-amber-400 font-semibold">
                      Balance Due: {formatPKR(b.remainingBalance)}
                    </p>
                  </div>

                  {canReturn && (
                    <button
                      type="button"
                      onClick={() => openReturnModal(b)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Inspect &amp; Return Vehicle
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Historical Return Inspection Log */}
      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold text-white">Completed Return History</h3>
        {returns.length === 0 ? (
          <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-8 text-center text-xs text-slate-500">
            Completed return inspections will appear here.
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0A1020] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-medium">Booking</th>
                    <th className="py-3 px-4 font-medium">Vehicle</th>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">Actual Return</th>
                    <th className="py-3 px-4 font-medium">Condition · Post-Status</th>
                    <th className="py-3 px-4 text-right font-medium">Late / Extra Fees</th>
                    <th className="py-3 px-4 text-right font-medium">Final Collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {returns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-mono-nums font-semibold text-slate-100">{r.bookingCode}</td>
                      <td className="py-3 px-4 font-mono-nums text-slate-200">{r.vehicleRegistration}</td>
                      <td className="py-3 px-4 text-slate-300">{r.customerName}</td>
                      <td className="py-3 px-4 font-mono-nums text-slate-300">
                        {formatDateTime(r.actualReturnDateTime)}
                        {r.isLate && <span className="text-rose-400 ml-1.5">({r.lateHours}h late)</span>}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {r.vehicleCondition} · <span className="text-emerald-400">{r.postReturnStatus}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums text-amber-400">
                        {formatPKR(r.lateFeeAmount + r.damageOrExtraFee)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums text-emerald-400 font-semibold">
                        {formatPKR(r.finalPaymentCollected)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Return Inspection Modal */}
      {inspectBooking && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl glass-elevated rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Vehicle Return Inspection · {inspectBooking.bookingCode}
                </h3>
                <p className="text-xs text-slate-400">
                  {inspectBooking.vehicleName} ({inspectBooking.vehicleRegistration}) · {inspectBooking.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectBooking(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReturn} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Actual Return Date &amp; Time *</label>
                  <input
                    required
                    type="datetime-local"
                    value={actualReturnDateTime}
                    onChange={(e) => setActualReturnDateTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Vehicle Inspection Condition *</label>
                  <select
                    value={vehicleCondition}
                    onChange={(e) => {
                      const cond = e.target.value as VehicleCondition;
                      setVehicleCondition(cond);
                      if (cond === 'Needs Maintenance') setPostReturnStatus('Under Maintenance');
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Post-Return Fleet Status *</label>
                  <select
                    value={postReturnStatus}
                    onChange={(e) => setPostReturnStatus(e.target.value as 'Available' | 'Under Maintenance')}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="Available">Available (Ready for next booking)</option>
                    <option value="Under Maintenance">Under Maintenance (Hold for repair)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Damage / Fuel / Extra Fee (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={damageOrExtraFee}
                    onChange={(e) => setDamageOrExtraFee(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Inspection &amp; Damage Notes</label>
                <input
                  value={damageNotes}
                  onChange={(e) => setDamageNotes(e.target.value)}
                  placeholder="Fuel tank level, mileage, scratches, tire condition..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              {settlement && (
                <div className="rounded-xl bg-[#0A1020] border border-slate-800 p-4 space-y-2 text-xs">
                  {settlement.isLate && (
                    <div className="flex items-center gap-2 text-amber-400 font-semibold pb-1">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>
                        Late Return Detected ({settlement.lateHours} hours overdue) &rarr; Late Fee{' '}
                        {formatPKR(settlement.lateFeeAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-300">
                    <span>Original Agreement Charges</span>
                    <span className="font-mono-nums">{formatPKR(inspectBooking.totalCharges)}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Late Return Fee + Inspection Fee</span>
                    <span className="font-mono-nums">
                      + {formatPKR(settlement.lateFeeAmount + (Number(damageOrExtraFee) || 0))}
                    </span>
                  </div>
                  <div className="flex justify-between text-white font-semibold pt-2 border-t border-slate-800">
                    <span>Updated Total Charges</span>
                    <span className="font-mono-nums">{formatPKR(settlement.updatedTotalCharges)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-400">
                    <span>Previously Paid</span>
                    <span className="font-mono-nums">{formatPKR(inspectBooking.totalPaid)}</span>
                  </div>
                  <div className="flex justify-between text-amber-400 font-semibold">
                    <span>Remaining After Final Payment</span>
                    <span className="font-mono-nums">{formatPKR(settlement.remainingBalanceAfterReturn)}</span>
                  </div>
                  {!settlement.isValid && settlement.error && (
                    <p className="text-rose-400 pt-1">{settlement.error}</p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Final Payment Collected Now (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={finalPaymentCollected}
                    onChange={(e) => setFinalPaymentCollected(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Final Payment Method</label>
                  <select
                    value={finalPaymentMethod}
                    onChange={(e) => setFinalPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setInspectBooking(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || (settlement ? !settlement.isValid : false)}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                >
                  {busy ? 'Processing Return...' : 'Complete Return & Update Fleet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

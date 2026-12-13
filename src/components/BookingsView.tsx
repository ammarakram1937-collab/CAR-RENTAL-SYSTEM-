import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  FileText,
  Play,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  formatCnicInput,
  formatDateTime,
  formatPKR,
  getBookingStatusTextClass,
  getSafeInputDateTime,
  isValidCnic,
} from '../lib/formatters';
import {
  createBookingTransaction,
  dispatchReservedBooking,
} from '../services/rentalService';
import type {
  Booking,
  BookingQuoteResult,
  BusinessSettings,
  Customer,
  Payment,
  PaymentMethod,
  UserAccount,
  Vehicle,
} from '../types/domain';
import { AgreementModal } from './AgreementModal';
import { UpdateAgreementModal } from './UpdateAgreementModal';

interface Props {
  userAccount: UserAccount;
  vehicles: Vehicle[];
  customers: Customer[];
  bookings: Booking[];
  payments: Payment[];
  settings: BusinessSettings;
  openCreateSignal: number;
}

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'];

export function BookingsView({
  userAccount,
  vehicles,
  customers,
  bookings,
  payments,
  settings,
  openCreateSignal,
}: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | Booking['status']>('All');
  const [createOpen, setCreateOpen] = useState(false);
  const [updateAgreementTarget, setUpdateAgreementTarget] = useState<Booking | null>(null);
  const [agreementData, setAgreementData] = useState<{ booking: Booking; payment?: Payment } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86400000);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const customerSearchRef = useRef<HTMLDivElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerCnic, setCustomerCnic] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [addressError, setAddressError] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState('');
  const [startDateTime, setStartDateTime] = useState(getSafeInputDateTime(now));
  const [expectedReturnDateTime, setExpectedReturnDateTime] = useState(getSafeInputDateTime(tomorrow));
  const [bookingStatus, setBookingStatus] = useState<'Active' | 'Reserved'>('Active');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [extraCharges, setExtraCharges] = useState(0);
  const [extraChargesReason, setExtraChargesReason] = useState('');
  const [advancePaid, setAdvancePaid] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [notes, setNotes] = useState('');

  const [quote, setQuote] = useState<BookingQuoteResult | null>(null);
  const [overlapInfo, setOverlapInfo] = useState<{ hasOverlap: boolean; conflictingBookingCode?: string }>({
    hasOverlap: false,
  });

  const canCreate = userAccount.role === 'owner' || userAccount.permissions?.createBookings;
  const canDiscount = userAccount.role === 'owner' || userAccount.permissions?.applyDiscounts;

  const activeFleet = useMemo(
    () => vehicles.filter((v) => !v.isArchived && v.status !== 'Under Maintenance'),
    [vehicles],
  );

  const selectedVehicle = useMemo(
    () => activeFleet.find((v) => v.id === vehicleId) || null,
    [activeFleet, vehicleId],
  );

  useEffect(() => {
    if (openCreateSignal > 0 && canCreate) {
      setCreateOpen(true);
      setError(null);
      setAddressError(null);
      if (!vehicleId && activeFleet.length > 0) {
        const firstAvailable = activeFleet.find((v) => v.status === 'Available') || activeFleet[0];
        setVehicleId(firstAvailable.id);
      }
    }
  }, [openCreateSignal, canCreate]);

  // Close smart customer search dropdown on outside click
  useEffect(() => {
    if (!customerDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        customerSearchRef.current &&
        !customerSearchRef.current.contains(event.target as Node)
      ) {
        setCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [customerDropdownOpen]);

  const matchingCustomers = useMemo(() => {
    const rawQuery = customerSearch.trim().toLowerCase();
    const digitQuery = rawQuery.replace(/\D/g, '');
    if (!rawQuery) return customers.slice(0, 50);

    return customers
      .filter((c) => {
        const name = (c.fullName || '').toLowerCase();
        const phone = c.phone || '';
        const cnic = c.cnic || '';
        const nameMatch = name.includes(rawQuery);
        const phoneRawMatch = phone.toLowerCase().includes(rawQuery);
        const cnicRawMatch = cnic.toLowerCase().includes(rawQuery);
        const digitMatch =
          digitQuery.length > 0 &&
          (phone.replace(/\D/g, '').includes(digitQuery) ||
            cnic.replace(/\D/g, '').includes(digitQuery));

        return nameMatch || phoneRawMatch || cnicRawMatch || digitMatch;
      })
      .slice(0, 50);
  }, [customers, customerSearch]);

  // Autofill customer details if selected from smart customer search
  const handleSelectExistingCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    setAddressError(null);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.fullName);
      setCustomerCnic(found.cnic);
      setCustomerPhone(found.phone);
      setCustomerAddress(found.address || '');
      setCustomerSearch(`${found.fullName} (${found.phone})`);
    } else {
      setCustomerName('');
      setCustomerCnic('');
      setCustomerPhone('');
      setCustomerAddress('');
      setCustomerSearch('');
    }
    setCustomerDropdownOpen(false);
  };

  // Authoritative backend calculation on input change
  useEffect(() => {
    if (!createOpen || !selectedVehicle) {
      setQuote(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await authFetch('/api/calculations/booking', {
          method: 'POST',
          body: JSON.stringify({
            vehicleId: selectedVehicle.id,
            existingBookings: bookings.map((b) => ({
              id: b.id,
              bookingCode: b.bookingCode,
              vehicleId: b.vehicleId,
              startDateTime: b.startDateTime,
              expectedReturnDateTime: b.expectedReturnDateTime,
              status: b.status,
            })),
            quoteInput: {
              startDateTime,
              expectedReturnDateTime,
              dailyRate: selectedVehicle.dailyRate,
              discountAmount: canDiscount ? Number(discountAmount) || 0 : 0,
              discountReason,
              extraCharges: Number(extraCharges) || 0,
              extraChargesReason,
              advancePaid: Number(advancePaid) || 0,
              allowDiscounts: canDiscount,
            },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            quote: BookingQuoteResult;
            overlap: { hasOverlap: boolean; conflictingBookingCode?: string };
          };
          setQuote(data.quote);
          setOverlapInfo(data.overlap);
        }
      } catch (err) {
        console.error('Quote calculation error:', err);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [
    createOpen,
    selectedVehicle,
    startDateTime,
    expectedReturnDateTime,
    discountAmount,
    discountReason,
    extraCharges,
    extraChargesReason,
    advancePaid,
    canDiscount,
    bookings,
  ]);

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAddressError(null);
    setSuccessMsg(null);

    if (!customerAddress.trim()) {
      setAddressError('Customer address is required and cannot contain only spaces.');
      addressInputRef.current?.focus();
      return;
    }
    if (!selectedVehicle) {
      setError('Please select a vehicle.');
      return;
    }
    if (!isValidCnic(customerCnic)) {
      setError('Customer CNIC must follow format XXXXX-XXXXXXX-X.');
      return;
    }
    if (overlapInfo.hasOverlap) {
      setError(`Booking conflicts with existing booking ${overlapInfo.conflictingBookingCode}.`);
      return;
    }

    setBusy(true);
    try {
      const res = await createBookingTransaction(userAccount.uid, userAccount.email, {
        existingCustomerId: selectedCustomerId || undefined,
        customerName,
        customerCnic,
        customerPhone,
        customerAddress,
        vehicle: selectedVehicle,
        startDateTime,
        expectedReturnDateTime,
        discountAmount: canDiscount ? Number(discountAmount) || 0 : 0,
        discountReason,
        extraCharges: Number(extraCharges) || 0,
        extraChargesReason,
        advancePaid: Number(advancePaid) || 0,
        paymentMethod,
        bookingStatus,
        notes,
        allowDiscounts: canDiscount,
        existingBookings: bookings,
        existingCustomers: customers,
      });

      setCreateOpen(false);
      setSuccessMsg(
        `Booking ${res.bookingCode} confirmed${res.receiptCode ? ` with receipt ${res.receiptCode}` : ''}.`,
      );

      // Construct preview agreement immediately from confirmed quote so staff can print right away
      if (quote) {
        const previewBooking: Booking = {
          id: res.bookingId,
          bookingCode: res.bookingCode,
          customerId: selectedCustomerId || 'new',
          customerName,
          customerCnic,
          customerPhone,
          vehicleId: selectedVehicle.id,
          vehicleName: selectedVehicle.name,
          vehicleBrand: selectedVehicle.brand,
          vehicleModel: selectedVehicle.model,
          vehicleRegistration: selectedVehicle.registrationNumber,
          startDateTime,
          expectedReturnDateTime,
          billableDays: quote.billableDays,
          dailyRate: selectedVehicle.dailyRate,
          baseCharges: quote.baseCharges,
          discountAmount: quote.discountAmount,
          discountReason,
          extraCharges: quote.extraCharges,
          extraChargesReason,
          totalCharges: quote.totalCharges,
          advancePaid: quote.advancePaid,
          totalPaid: quote.advancePaid,
          remainingBalance: quote.remainingBalance,
          paymentMethod,
          status: bookingStatus,
          notes,
          createdBy: userAccount.uid,
        };
        const previewPayment: Payment | undefined =
          res.receiptCode && quote.advancePaid > 0
            ? {
                id: 'new',
                receiptCode: res.receiptCode,
                bookingId: res.bookingId,
                bookingCode: res.bookingCode,
                customerId: selectedCustomerId || 'new',
                customerName,
                amount: quote.advancePaid,
                paymentMethod,
                paymentType: 'Advance',
                notes: 'Advance payment at booking creation',
                paidAt: new Date().toISOString().slice(0, 16),
                createdBy: userAccount.uid,
              }
            : undefined;
        setAgreementData({ booking: previewBooking, payment: previewPayment });
      }

      // Reset form
      setSelectedCustomerId('');
      setCustomerSearch('');
      setCustomerDropdownOpen(false);
      setCustomerName('');
      setCustomerCnic('');
      setCustomerPhone('');
      setCustomerAddress('');
      setAddressError(null);
      setDiscountAmount(0);
      setDiscountReason('');
      setExtraCharges(0);
      setExtraChargesReason('');
      setAdvancePaid(0);
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create booking.');
    } finally {
      setBusy(false);
    }
  };

  const handleDispatch = async (b: Booking) => {
    setBusy(true);
    setError(null);
    try {
      await dispatchReservedBooking(userAccount.uid, userAccount.email, b);
      setSuccessMsg(`Booking ${b.bookingCode} is now Active and ${b.vehicleRegistration} is Currently Rented.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch booking.');
    } finally {
      setBusy(false);
    }
  };

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'All' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.bookingCode.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.customerCnic.toLowerCase().includes(q) ||
        b.vehicleRegistration.toLowerCase().includes(q) ||
        b.vehicleName.toLowerCase().includes(q)
      );
    });
  }, [bookings, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search booking code, customer, CNIC, or plate..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0D1426] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1426] border border-slate-800">
            {(['All', 'Active', 'Reserved', 'Returned', 'Cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setCreateOpen(true);
              setError(null);
              setAddressError(null);
              if (!vehicleId && activeFleet.length > 0) {
                const avail = activeFleet.find((v) => v.status === 'Available') || activeFleet[0];
                setVehicleId(avail.id);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Booking
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200">
          {successMsg}
        </div>
      )}

      {bookings.length === 0 ? (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-10 text-center space-y-3">
          <CalendarPlus className="w-10 h-10 text-blue-400 mx-auto" />
          <h3 className="font-display text-lg font-semibold text-white">No Bookings Created Yet</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Create your first digital car rental booking to calculate PKR charges, collect advance payments, and print an
            official AL-MAKAH MOTORS agreement.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0A1020] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Booking ID</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Vehicle</th>
                  <th className="py-3 px-4 font-medium">Schedule</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 text-right font-medium">Total</th>
                  <th className="py-3 px-4 text-right font-medium">Paid</th>
                  <th className="py-3 px-4 text-right font-medium">Remaining</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredBookings.map((b) => {
                  const linkedPay = payments.find((p) => p.bookingId === b.id);
                  return (
                    <tr key={b.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-mono-nums font-semibold text-slate-100">{b.bookingCode}</td>
                      <td className="py-3 px-4">
                        <p className="text-slate-100 font-medium">{b.customerName}</p>
                        <p className="text-[11px] text-slate-400 font-mono-nums">{b.customerCnic}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-200">{b.vehicleName}</p>
                        <p className="text-[11px] text-slate-400 font-mono-nums">{b.vehicleRegistration}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        <p>{formatDateTime(b.startDateTime)}</p>
                        <p className="text-[11px] text-slate-400">to {formatDateTime(b.expectedReturnDateTime)}</p>
                      </td>
                      <td className={`py-3 px-4 font-semibold ${getBookingStatusTextClass(b.status)}`}>{b.status}</td>
                      <td className="py-3 px-4 text-right font-mono-nums text-white">{formatPKR(b.totalCharges)}</td>
                      <td className="py-3 px-4 text-right font-mono-nums text-emerald-400">{formatPKR(b.totalPaid)}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono-nums font-semibold ${
                          b.remainingBalance > 0 ? 'text-amber-400' : 'text-slate-400'
                        }`}
                      >
                        {formatPKR(b.remainingBalance)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {b.status === 'Reserved' && canCreate && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDispatch(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                              title="Hand over keys & mark Currently Rented"
                            >
                              <Play className="w-3 h-3" />
                              Dispatch
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setAgreementData({ booking: b, payment: linkedPay })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            Agreement
                          </button>
                          {userAccount.role === 'owner' && (b.status === 'Active' || b.status === 'Reserved') && (
                            <button
                              type="button"
                              onClick={() => setUpdateAgreementTarget(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Update Agreement
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Booking Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl glass-elevated rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-white">New Car Rental Booking</h3>
                <p className="text-xs text-slate-400">
                  AL-MAKAH MOTORS · Overlap-checked &amp; server-calculated in PKR
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setAddressError(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmitBooking} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-5">
                {/* Customer Selection */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-blue-400">1. Customer Information</h4>
                    {customers.length > 0 && (
                      <div ref={customerSearchRef} className="relative w-full sm:w-[340px]">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={customerSearch}
                            onFocus={() => setCustomerDropdownOpen(true)}
                            onChange={(e) => {
                              setCustomerSearch(e.target.value);
                              setCustomerDropdownOpen(true);
                              if (selectedCustomerId) {
                                setSelectedCustomerId('');
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setCustomerDropdownOpen(false);
                              }
                            }}
                            placeholder="Search Previous Customers by Name, Phone Number or CNIC..."
                            className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                          />
                          {(customerSearch || selectedCustomerId) && (
                            <button
                              type="button"
                              onClick={() => handleSelectExistingCustomer('')}
                              title="Switch to New Walk-in Customer"
                              aria-label="Clear selected customer"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {customerDropdownOpen && (
                          <div className="absolute right-0 left-0 mt-1.5 z-30 rounded-xl bg-[#0A1020] border border-slate-800 shadow-xl overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleSelectExistingCustomer('')}
                              className={`w-full text-left px-3 py-2 text-xs border-b border-slate-800/80 transition-colors cursor-pointer ${
                                !selectedCustomerId
                                  ? 'bg-blue-600/15 text-blue-300 font-medium'
                                  : 'text-slate-300 hover:bg-slate-800/60'
                              }`}
                            >
                              -- New Walk-in Customer --
                            </button>

                            <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/60">
                              {matchingCustomers.length === 0 ? (
                                <p className="px-3 py-2.5 text-xs text-slate-500">
                                  No matching previous customers found.
                                </p>
                              ) : (
                                matchingCustomers.map((c) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => handleSelectExistingCustomer(c.id)}
                                    className={`w-full text-left px-3 py-2 transition-colors cursor-pointer ${
                                      selectedCustomerId === c.id
                                        ? 'bg-blue-600/20 text-white'
                                        : 'hover:bg-slate-800/60 text-slate-200'
                                    }`}
                                  >
                                    <p className="text-xs font-medium text-white truncate">
                                      {c.fullName}
                                    </p>
                                    <p className="text-[11px] text-slate-400 font-mono-nums truncate">
                                      {c.phone} · {c.cnic}
                                    </p>
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Full Name *</label>
                      <input
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Customer full name"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">CNIC Number *</label>
                      <input
                        required
                        value={customerCnic}
                        onChange={(e) => setCustomerCnic(formatCnicInput(e.target.value))}
                        placeholder="35202-1234567-1"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Phone Number *</label>
                      <input
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="0300-1234567"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Customer Address * (Required)</label>
                      <input
                        ref={addressInputRef}
                        required
                        aria-invalid={Boolean(addressError)}
                        value={customerAddress}
                        onChange={(e) => {
                          setCustomerAddress(e.target.value);
                          if (addressError && e.target.value.trim()) {
                            setAddressError(null);
                          }
                        }}
                        onInvalid={(e) => {
                          e.preventDefault();
                          setAddressError('Customer address is required.');
                          addressInputRef.current?.focus();
                        }}
                        placeholder="City / Sector / Street"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                      {addressError && (
                        <p role="alert" className="mt-1 text-xs text-rose-400">
                          {addressError}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Vehicle & Dates */}
                <div className="space-y-3 pt-2 border-t border-slate-800/80">
                  <h4 className="text-xs font-semibold text-blue-400">2. Vehicle &amp; Rental Duration</h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-slate-300 mb-1">Select Vehicle *</label>
                      <select
                        required
                        value={vehicleId}
                        onChange={(e) => setVehicleId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="">Select a fleet vehicle...</option>
                        {activeFleet.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({v.registrationNumber}) — {formatPKR(v.dailyRate)}/day [{v.status}]
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Start Date &amp; Time *</label>
                      <input
                        required
                        type="datetime-local"
                        value={startDateTime}
                        onChange={(e) => setStartDateTime(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Expected Return Date &amp; Time *</label>
                      <input
                        required
                        type="datetime-local"
                        value={expectedReturnDateTime}
                        onChange={(e) => setExpectedReturnDateTime(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Booking Type</label>
                      <select
                        value={bookingStatus}
                        onChange={(e) => setBookingStatus(e.target.value as 'Active' | 'Reserved')}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="Active">Immediate Dispatch (Currently Rented)</option>
                        <option value="Reserved">Advance Reservation (Reserved)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Payment Method *</label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Adjustments & Advance Payment */}
                <div className="space-y-3 pt-2 border-t border-slate-800/80">
                  <h4 className="text-xs font-semibold text-blue-400">3. Adjustments &amp; Advance Payment</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {canDiscount && (
                      <>
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">Discount (PKR)</label>
                          <input
                            type="number"
                            min={0}
                            value={discountAmount}
                            onChange={(e) => setDiscountAmount(Number(e.target.value))}
                            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">
                            Discount Reason {discountAmount > 0 ? '*' : ''}
                          </label>
                          <input
                            required={discountAmount > 0}
                            value={discountReason}
                            onChange={(e) => setDiscountReason(e.target.value)}
                            placeholder="e.g. Long-term weekly discount"
                            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Additional Charges (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={extraCharges}
                        onChange={(e) => setExtraCharges(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">
                        Extra Charges Reason {extraCharges > 0 ? '*' : ''}
                      </label>
                      <input
                        required={extraCharges > 0}
                        value={extraChargesReason}
                        onChange={(e) => setExtraChargesReason(e.target.value)}
                        placeholder="e.g. Chauffeur / Delivery fee"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Advance Payment Received (PKR)</label>
                      <input
                        type="number"
                        min={0}
                        value={advancePaid}
                        onChange={(e) => setAdvancePaid(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Booking Notes</label>
                      <input
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Destination city, security deposit notes..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Backend-Calculated Summary */}
              <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-[#0A1020] border border-slate-800 p-5 space-y-5">
                <div className="space-y-4">
                  <h4 className="font-display text-base font-semibold text-white">Charge Breakdown (PKR)</h4>

                  {overlapInfo.hasOverlap && (
                    <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 p-3 flex items-start gap-2.5 text-xs text-rose-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                      <span>
                        Schedule overlaps with booking <strong>{overlapInfo.conflictingBookingCode}</strong>. Select
                        another car or adjust rental dates.
                      </span>
                    </div>
                  )}

                  {quote && !quote.isValid && quote.error && (
                    <div className="rounded-xl bg-amber-950/50 border border-amber-500/40 p-3 text-xs text-amber-200">
                      {quote.error}
                    </div>
                  )}

                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between text-slate-300">
                      <span>Rental Rate (12h Period)</span>
                      <span className="font-mono-nums">{formatPKR(selectedVehicle?.dailyRate || 0)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Billable Rental Duration</span>
                      <span className="font-mono-nums">
                        {quote ? `${quote.billableDays} × 12h period(s) (${quote.durationHours}h)` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Base Charges</span>
                      <span className="font-mono-nums">{formatPKR(quote?.baseCharges || 0)}</span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-400">
                        <span>Discount</span>
                        <span className="font-mono-nums">- {formatPKR(quote?.discountAmount || 0)}</span>
                      </div>
                    )}
                    {extraCharges > 0 && (
                      <div className="flex justify-between text-slate-200">
                        <span>Additional Charges</span>
                        <span className="font-mono-nums">+ {formatPKR(quote?.extraCharges || 0)}</span>
                      </div>
                    )}

                    <div className="pt-3 border-t border-slate-800 flex justify-between text-sm font-semibold text-white">
                      <span>Total Rental Charges</span>
                      <span className="font-mono-nums">{formatPKR(quote?.totalCharges || 0)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-400">
                      <span>Advance Payment ({paymentMethod})</span>
                      <span className="font-mono-nums">{formatPKR(quote?.advancePaid || 0)}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-800 flex justify-between text-sm font-semibold text-amber-400">
                      <span>Remaining Balance</span>
                      <span className="font-mono-nums">{formatPKR(quote?.remainingBalance || 0)}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-4 border-t border-slate-800">
                  <button
                    type="submit"
                    disabled={busy || !quote?.isValid || overlapInfo.hasOverlap}
                    className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {busy ? 'Creating Booking & Agreement...' : 'Confirm Booking & Generate Agreement'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="w-full py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {updateAgreementTarget && (
        <UpdateAgreementModal
          booking={updateAgreementTarget}
          payments={payments}
          existingBookings={bookings}
          userAccount={userAccount}
          onClose={() => setUpdateAgreementTarget(null)}
          onUpdated={({ updatedBooking, newPayment }) => {
            setUpdateAgreementTarget(null);
            setSuccessMsg(
              `Agreement ${updatedBooking.bookingCode} updated${
                newPayment ? ` with payment receipt ${newPayment.receiptCode}` : ''
              }.`,
            );
            const fallbackPayment = payments.find((p) => p.bookingId === updatedBooking.id);
            setAgreementData({
              booking: updatedBooking,
              payment: newPayment || fallbackPayment,
            });
          }}
        />
      )}

      {agreementData && (
        <AgreementModal
          booking={agreementData.booking}
          payment={agreementData.payment}
          settings={settings}
          onClose={() => setAgreementData(null)}
        />
      )}
    </div>
  );
}

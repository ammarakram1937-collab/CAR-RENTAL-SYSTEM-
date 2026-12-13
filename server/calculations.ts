import type {
  Booking,
  BookingQuoteInput,
  BookingQuoteResult,
  Expense,
  FinancialSummary,
  Payment,
  ReturnSettlementInput,
  ReturnSettlementResult,
} from '../src/types/domain.ts';

function roundPkr(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

const TWELVE_HOUR_MS = 1000 * 60 * 60 * 12;
const WALL_CLOCK_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

function parseWallClockEpochMs(raw?: string): number {
  if (!raw || typeof raw !== 'string') return Number.NaN;
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;

  const hasExplicitTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  if (!hasExplicitTz) {
    const m = WALL_CLOCK_RE.exec(trimmed);
    if (m) {
      return Date.UTC(
        Number(m[1]),
        Number(m[2]) - 1,
        Number(m[3]),
        Number(m[4] || 0),
        Number(m[5] || 0),
        Number(m[6] || 0),
      );
    }
  }
  return new Date(trimmed).getTime();
}

export function calculateBookingQuote(input: BookingQuoteInput): BookingQuoteResult {
  const startMs = parseWallClockEpochMs(input.startDateTime);
  const endMs = parseWallClockEpochMs(input.expectedReturnDateTime);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return {
      billableDays: 0,
      durationHours: 0,
      baseCharges: 0,
      discountAmount: 0,
      extraCharges: 0,
      totalCharges: 0,
      advancePaid: 0,
      remainingBalance: 0,
      isValid: false,
      error: 'Start and expected return date/time must be valid.',
    };
  }

  const diffMs = endMs - startMs;
  if (diffMs <= 0) {
    return {
      billableDays: 0,
      durationHours: 0,
      baseCharges: 0,
      discountAmount: 0,
      extraCharges: 0,
      totalCharges: 0,
      advancePaid: 0,
      remainingBalance: 0,
      isValid: false,
      error: 'Expected return date and time must be after rental start date and time.',
    };
  }

  const durationHours = roundPkr(diffMs / (1000 * 60 * 60));
  // Every vehicle rate covers one 12-hour rental period; partial periods charge the next 12-hour block
  const billableDays = Math.max(1, Math.ceil(diffMs / TWELVE_HOUR_MS));

  const dailyRate = Math.max(0, Number(input.dailyRate) || 0);
  const baseCharges = roundPkr(billableDays * dailyRate);

  const requestedDiscount = Math.max(0, Number(input.discountAmount) || 0);
  if (requestedDiscount > 0 && !input.allowDiscounts) {
    return {
      billableDays,
      durationHours,
      baseCharges,
      discountAmount: 0,
      extraCharges: 0,
      totalCharges: baseCharges,
      advancePaid: 0,
      remainingBalance: baseCharges,
      isValid: false,
      error: 'Only authorized staff or owner can apply discounts.',
    };
  }

  if (requestedDiscount > 0 && !(input.discountReason || '').trim()) {
    return {
      billableDays,
      durationHours,
      baseCharges,
      discountAmount: requestedDiscount,
      extraCharges: 0,
      totalCharges: baseCharges,
      advancePaid: 0,
      remainingBalance: baseCharges,
      isValid: false,
      error: 'A recorded reason is required when applying a discount.',
    };
  }

  const extraCharges = Math.max(0, Number(input.extraCharges) || 0);
  if (extraCharges > 0 && !(input.extraChargesReason || '').trim()) {
    return {
      billableDays,
      durationHours,
      baseCharges,
      discountAmount: requestedDiscount,
      extraCharges,
      totalCharges: baseCharges,
      advancePaid: 0,
      remainingBalance: baseCharges,
      isValid: false,
      error: 'A recorded reason is required when adding additional charges.',
    };
  }

  const totalCharges = roundPkr(Math.max(0, baseCharges - requestedDiscount + extraCharges));
  const advancePaid = Math.max(0, Number(input.advancePaid) || 0);

  if (advancePaid > totalCharges) {
    return {
      billableDays,
      durationHours,
      baseCharges,
      discountAmount: requestedDiscount,
      extraCharges,
      totalCharges,
      advancePaid,
      remainingBalance: 0,
      isValid: false,
      error: 'Advance payment cannot exceed total rental charges.',
    };
  }

  const remainingBalance = roundPkr(Math.max(0, totalCharges - advancePaid));

  return {
    billableDays,
    durationHours,
    baseCharges,
    discountAmount: roundPkr(requestedDiscount),
    extraCharges: roundPkr(extraCharges),
    totalCharges,
    advancePaid: roundPkr(advancePaid),
    remainingBalance,
    isValid: true,
  };
}

export function checkVehicleOverlap(
  vehicleId: string,
  startDateTime: string,
  expectedReturnDateTime: string,
  existingBookings: Pick<Booking, 'id' | 'bookingCode' | 'vehicleId' | 'startDateTime' | 'expectedReturnDateTime' | 'status'>[],
  excludeBookingId?: string,
): { hasOverlap: boolean; conflictingBookingCode?: string } {
  const newStart = new Date(startDateTime).getTime();
  const newEnd = new Date(expectedReturnDateTime).getTime();
  if (Number.isNaN(newStart) || Number.isNaN(newEnd)) {
    return { hasOverlap: false };
  }

  for (const b of existingBookings) {
    if (b.vehicleId !== vehicleId) continue;
    if (excludeBookingId && b.id === excludeBookingId) continue;
    if (b.status === 'Cancelled' || b.status === 'Returned') continue;

    const bStart = new Date(b.startDateTime).getTime();
    const bEnd = new Date(b.expectedReturnDateTime).getTime();
    if (Number.isNaN(bStart) || Number.isNaN(bEnd)) continue;

    if (newStart < bEnd && newEnd > bStart) {
      return { hasOverlap: true, conflictingBookingCode: b.bookingCode };
    }
  }
  return { hasOverlap: false };
}

export interface BookingExtensionInput {
  bookingId: string;
  vehicleId: string;
  startDateTime: string;
  originalExpectedReturnDateTime: string;
  revisedExpectedReturnDateTime: string;
  originalBillableDays: number;
  dailyRate: number;
  originalBaseCharges: number;
  discountAmount: number;
  discountReason?: string;
  existingExtraCharges: number;
  existingExtraChargesReason?: string;
  additionalExtraCharges: number;
  additionalExtraChargesReason?: string;
  currentTotalPaid: number;
  additionalPaymentAmount: number;
  existingBookings: Pick<
    Booking,
    'id' | 'bookingCode' | 'vehicleId' | 'startDateTime' | 'expectedReturnDateTime' | 'status'
  >[];
}

export interface BookingExtensionResult {
  isValid: boolean;
  error?: string;
  hasOverlap: boolean;
  conflictingBookingCode?: string;
  originalBillableDays: number;
  updatedBillableDays: number;
  additionalDays: number;
  updatedBaseCharges: number;
  additionalRentalCharges: number;
  updatedExtraCharges: number;
  updatedExtraChargesReason: string;
  updatedTotalCharges: number;
  previousTotalPaid: number;
  additionalPaymentAmount: number;
  updatedTotalPaid: number;
  updatedRemainingBalance: number;
  paymentStatus: 'Paid in Full' | 'Partially Paid' | 'Unpaid';
}

export function calculateBookingExtensionQuote(
  input: BookingExtensionInput,
): BookingExtensionResult {
  const origStartMs = parseWallClockEpochMs(input.startDateTime);
  const origEndMs = parseWallClockEpochMs(input.originalExpectedReturnDateTime);
  const revEndMs = parseWallClockEpochMs(input.revisedExpectedReturnDateTime);

  const prevPaid = roundPkr(Math.max(0, Number(input.currentTotalPaid) || 0));
  const addPay = roundPkr(Math.max(0, Number(input.additionalPaymentAmount) || 0));
  const addExtra = roundPkr(Math.max(0, Number(input.additionalExtraCharges) || 0));
  const existingExtra = roundPkr(Math.max(0, Number(input.existingExtraCharges) || 0));
  const combinedExtra = roundPkr(existingExtra + addExtra);

  const combinedExtraReasonParts = [
    (input.existingExtraChargesReason || '').trim(),
    addExtra > 0 ? (input.additionalExtraChargesReason || '').trim() : '',
  ].filter(Boolean);
  const combinedExtraReason = combinedExtraReasonParts.join(' | ');

  if (Number.isNaN(origStartMs) || Number.isNaN(origEndMs) || Number.isNaN(revEndMs)) {
    return {
      isValid: false,
      error: 'Original and revised return date/time must be valid.',
      hasOverlap: false,
      originalBillableDays: input.originalBillableDays,
      updatedBillableDays: input.originalBillableDays,
      additionalDays: 0,
      updatedBaseCharges: input.originalBaseCharges,
      additionalRentalCharges: 0,
      updatedExtraCharges: combinedExtra,
      updatedExtraChargesReason: combinedExtraReason,
      updatedTotalCharges: roundPkr(input.originalBaseCharges - input.discountAmount + combinedExtra),
      previousTotalPaid: prevPaid,
      additionalPaymentAmount: addPay,
      updatedTotalPaid: roundPkr(prevPaid + addPay),
      updatedRemainingBalance: 0,
      paymentStatus: 'Unpaid',
    };
  }

  if (addExtra > 0 && !(input.additionalExtraChargesReason || '').trim()) {
    return {
      isValid: false,
      error: 'A recorded reason is required when adding additional extra charges.',
      hasOverlap: false,
      originalBillableDays: input.originalBillableDays,
      updatedBillableDays: input.originalBillableDays,
      additionalDays: 0,
      updatedBaseCharges: input.originalBaseCharges,
      additionalRentalCharges: 0,
      updatedExtraCharges: combinedExtra,
      updatedExtraChargesReason: combinedExtraReason,
      updatedTotalCharges: roundPkr(input.originalBaseCharges - input.discountAmount + combinedExtra),
      previousTotalPaid: prevPaid,
      additionalPaymentAmount: addPay,
      updatedTotalPaid: roundPkr(prevPaid + addPay),
      updatedRemainingBalance: 0,
      paymentStatus: prevPaid > 0 ? 'Partially Paid' : 'Unpaid',
    };
  }

  if (revEndMs < origEndMs) {
    return {
      isValid: false,
      error: 'Revised expected return date and time cannot be earlier than the original expected return.',
      hasOverlap: false,
      originalBillableDays: input.originalBillableDays,
      updatedBillableDays: input.originalBillableDays,
      additionalDays: 0,
      updatedBaseCharges: input.originalBaseCharges,
      additionalRentalCharges: 0,
      updatedExtraCharges: combinedExtra,
      updatedExtraChargesReason: combinedExtraReason,
      updatedTotalCharges: roundPkr(input.originalBaseCharges - input.discountAmount + combinedExtra),
      previousTotalPaid: prevPaid,
      additionalPaymentAmount: addPay,
      updatedTotalPaid: roundPkr(prevPaid + addPay),
      updatedRemainingBalance: 0,
      paymentStatus: prevPaid > 0 ? 'Partially Paid' : 'Unpaid',
    };
  }

  const origDurationMs = Math.max(1, origEndMs - origStartMs);
  const revDurationMs = Math.max(1, revEndMs - origStartMs);
  const origBlocks12h = Math.max(1, Math.ceil(origDurationMs / TWELVE_HOUR_MS));
  const revBlocks12h = Math.max(1, Math.ceil(revDurationMs / TWELVE_HOUR_MS));

  // Preserve previously finalized/signed agreement totals and bill ONLY additional 12-hour blocks for extensions
  const additionalDays = Math.max(0, revBlocks12h - origBlocks12h);
  const dailyRate = Math.max(0, Number(input.dailyRate) || 0);
  const additionalRentalCharges = roundPkr(additionalDays * dailyRate);
  const updatedBillableDays = Math.max(1, input.originalBillableDays + additionalDays);
  const updatedBaseCharges = roundPkr(input.originalBaseCharges + additionalRentalCharges);
  const updatedTotalCharges = roundPkr(
    Math.max(0, updatedBaseCharges - (Number(input.discountAmount) || 0) + combinedExtra),
  );

  const overlap = checkVehicleOverlap(
    input.vehicleId,
    input.startDateTime,
    input.revisedExpectedReturnDateTime,
    input.existingBookings,
    input.bookingId,
  );

  const updatedTotalPaid = roundPkr(prevPaid + addPay);
  const updatedRemainingBalance = roundPkr(Math.max(0, updatedTotalCharges - updatedTotalPaid));
  const paymentStatus: BookingExtensionResult['paymentStatus'] =
    updatedRemainingBalance === 0
      ? 'Paid in Full'
      : updatedTotalPaid > 0
        ? 'Partially Paid'
        : 'Unpaid';

  if (updatedTotalPaid > updatedTotalCharges) {
    return {
      isValid: false,
      error: 'Additional payment cannot exceed the updated remaining balance.',
      hasOverlap: overlap.hasOverlap,
      conflictingBookingCode: overlap.conflictingBookingCode,
      originalBillableDays: input.originalBillableDays,
      updatedBillableDays,
      additionalDays,
      updatedBaseCharges,
      additionalRentalCharges,
      updatedExtraCharges: combinedExtra,
      updatedExtraChargesReason: combinedExtraReason,
      updatedTotalCharges,
      previousTotalPaid: prevPaid,
      additionalPaymentAmount: addPay,
      updatedTotalPaid,
      updatedRemainingBalance: 0,
      paymentStatus: 'Paid in Full',
    };
  }

  return {
    isValid: true,
    hasOverlap: overlap.hasOverlap,
    conflictingBookingCode: overlap.conflictingBookingCode,
    originalBillableDays: input.originalBillableDays,
    updatedBillableDays,
    additionalDays,
    updatedBaseCharges,
    additionalRentalCharges,
    updatedExtraCharges: combinedExtra,
    updatedExtraChargesReason: combinedExtraReason,
    updatedTotalCharges,
    previousTotalPaid: prevPaid,
    additionalPaymentAmount: addPay,
    updatedTotalPaid,
    updatedRemainingBalance,
    paymentStatus,
  };
}

export function calculateReturnSettlement(input: ReturnSettlementInput): ReturnSettlementResult {
  const expected = new Date(input.expectedReturnDateTime);
  const actual = new Date(input.actualReturnDateTime);

  if (Number.isNaN(expected.getTime()) || Number.isNaN(actual.getTime())) {
    return {
      isLate: false,
      lateMinutes: 0,
      lateHours: 0,
      lateDaysCharged: 0,
      lateFeeAmount: 0,
      updatedTotalCharges: input.currentTotalCharges,
      updatedTotalPaid: input.currentTotalPaid,
      remainingBalanceAfterReturn: Math.max(0, input.currentTotalCharges - input.currentTotalPaid),
      isValid: false,
      error: 'Expected and actual return date/time must be valid.',
    };
  }

  const diffMs = actual.getTime() - expected.getTime();
  const graceMs = Math.max(0, Number(input.lateReturnGraceMinutes) || 0) * 60 * 1000;
  const isLate = diffMs > graceMs;

  let lateMinutes = 0;
  let lateHours = 0;
  let lateDaysCharged = 0;
  let lateFeeAmount = 0;

  if (isLate) {
    lateMinutes = Math.ceil(diffMs / (1000 * 60));
    lateHours = roundPkr(diffMs / (1000 * 60 * 60));
    const dailyRate = Math.max(0, Number(input.dailyRate) || 0);

    if (input.lateFeeMode === 'daily') {
      lateDaysCharged = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      lateFeeAmount = roundPkr(lateDaysCharged * dailyRate);
    } else {
      const chargeableHours = Math.max(1, Math.ceil((diffMs - graceMs) / (1000 * 60 * 60)));
      const hourlyPercent = Math.max(0, Number(input.lateHourlyRatePercent) || 10);
      const perHourFee = (dailyRate * hourlyPercent) / 100;
      lateDaysCharged = roundPkr(chargeableHours / 24);
      lateFeeAmount = roundPkr(chargeableHours * perHourFee);
    }
  }

  const damageOrExtraFee = Math.max(0, Number(input.damageOrExtraFee) || 0);
  const updatedTotalCharges = roundPkr(
    Math.max(0, Number(input.currentTotalCharges) + lateFeeAmount + damageOrExtraFee),
  );
  const finalPaymentCollected = Math.max(0, Number(input.finalPaymentCollected) || 0);
  const updatedTotalPaid = roundPkr(Number(input.currentTotalPaid) + finalPaymentCollected);

  if (updatedTotalPaid > updatedTotalCharges) {
    return {
      isLate,
      lateMinutes,
      lateHours,
      lateDaysCharged,
      lateFeeAmount,
      updatedTotalCharges,
      updatedTotalPaid,
      remainingBalanceAfterReturn: 0,
      isValid: false,
      error: 'Final payment collected exceeds the remaining balance due.',
    };
  }

  const remainingBalanceAfterReturn = roundPkr(Math.max(0, updatedTotalCharges - updatedTotalPaid));

  return {
    isLate,
    lateMinutes,
    lateHours,
    lateDaysCharged,
    lateFeeAmount,
    updatedTotalCharges,
    updatedTotalPaid,
    remainingBalanceAfterReturn,
    isValid: true,
  };
}

export function computeFinancialReport(
  bookings: Booking[],
  payments: Payment[],
  expenses: Expense[],
  referenceDateIso?: string,
): FinancialSummary {
  const refDate = referenceDateIso ? new Date(referenceDateIso) : new Date();
  const todayStr = refDate.toISOString().slice(0, 10);
  const monthStr = refDate.toISOString().slice(0, 7);

  const validBookings = bookings.filter((b) => b.status !== 'Cancelled');

  let totalRevenue = 0;
  let todaysRevenue = 0;
  let monthlyRevenue = 0;
  let outstandingReceivables = 0;

  for (const b of validBookings) {
    const charges = Number(b.totalCharges) || 0;
    const remaining = Math.max(0, Number(b.remainingBalance) || 0);
    totalRevenue += charges;
    outstandingReceivables += remaining;

    const dateKey = (b.startDateTime || '').slice(0, 10);
    if (dateKey === todayStr) {
      todaysRevenue += charges;
    }
    if ((b.startDateTime || '').slice(0, 7) === monthStr) {
      monthlyRevenue += charges;
    }
  }

  let totalCashCollected = 0;
  let todaysCashCollected = 0;
  let monthlyCashCollected = 0;
  let totalAdvancePayments = 0;

  const methodTotals: Record<string, { amount: number; count: number }> = {
    Cash: { amount: 0, count: 0 },
    JazzCash: { amount: 0, count: 0 },
    EasyPaisa: { amount: 0, count: 0 },
    'Bank Transfer': { amount: 0, count: 0 },
  };

  for (const p of payments) {
    const amt = Number(p.amount) || 0;
    totalCashCollected += amt;
    if (p.paymentType === 'Advance') {
      totalAdvancePayments += amt;
    }
    const pDate = (p.paidAt || '').slice(0, 10);
    if (pDate === todayStr) {
      todaysCashCollected += amt;
    }
    if ((p.paidAt || '').slice(0, 7) === monthStr) {
      monthlyCashCollected += amt;
    }
    if (!methodTotals[p.paymentMethod]) {
      methodTotals[p.paymentMethod] = { amount: 0, count: 0 };
    }
    methodTotals[p.paymentMethod].amount += amt;
    methodTotals[p.paymentMethod].count += 1;
  }

  let totalExpenses = 0;
  let monthlyExpenses = 0;
  const catTotals: Record<string, number> = {};

  for (const e of expenses) {
    const amt = Number(e.amount) || 0;
    totalExpenses += amt;
    if ((e.expenseDate || '').slice(0, 7) === monthStr) {
      monthlyExpenses += amt;
    }
    catTotals[e.category] = (catTotals[e.category] || 0) + amt;
  }

  // Build 6-month series ending in refDate's month
  const monthlyMap: Record<
    string,
    { month: string; revenue: number; collected: number; expenses: number; profit: number; bookings: number }
  > = {};

  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    monthlyMap[key] = { month: label, revenue: 0, collected: 0, expenses: 0, profit: 0, bookings: 0 };
  }

  for (const b of validBookings) {
    const k = (b.startDateTime || '').slice(0, 7);
    if (monthlyMap[k]) {
      monthlyMap[k].revenue += Number(b.totalCharges) || 0;
      monthlyMap[k].bookings += 1;
    }
  }
  for (const p of payments) {
    const k = (p.paidAt || '').slice(0, 7);
    if (monthlyMap[k]) {
      monthlyMap[k].collected += Number(p.amount) || 0;
    }
  }
  for (const e of expenses) {
    const k = (e.expenseDate || '').slice(0, 7);
    if (monthlyMap[k]) {
      monthlyMap[k].expenses += Number(e.amount) || 0;
    }
  }
  for (const k of Object.keys(monthlyMap)) {
    monthlyMap[k].revenue = roundPkr(monthlyMap[k].revenue);
    monthlyMap[k].collected = roundPkr(monthlyMap[k].collected);
    monthlyMap[k].expenses = roundPkr(monthlyMap[k].expenses);
    monthlyMap[k].profit = roundPkr(monthlyMap[k].revenue - monthlyMap[k].expenses);
  }

  // Build 14-day daily series
  const dailyMap: Record<string, { date: string; revenue: number; collected: number; expenses: number }> = {};
  for (let i = 13; i >= 0; i--) {
    const d = new Date(refDate.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    dailyMap[key] = { date: label, revenue: 0, collected: 0, expenses: 0 };
  }

  for (const b of validBookings) {
    const k = (b.startDateTime || '').slice(0, 10);
    if (dailyMap[k]) dailyMap[k].revenue += Number(b.totalCharges) || 0;
  }
  for (const p of payments) {
    const k = (p.paidAt || '').slice(0, 10);
    if (dailyMap[k]) dailyMap[k].collected += Number(p.amount) || 0;
  }
  for (const e of expenses) {
    const k = (e.expenseDate || '').slice(0, 10);
    if (dailyMap[k]) dailyMap[k].expenses += Number(e.amount) || 0;
  }

  return {
    totalRevenue: roundPkr(totalRevenue),
    todaysRevenue: roundPkr(todaysRevenue),
    monthlyRevenue: roundPkr(monthlyRevenue),
    totalCashCollected: roundPkr(totalCashCollected),
    todaysCashCollected: roundPkr(todaysCashCollected),
    monthlyCashCollected: roundPkr(monthlyCashCollected),
    totalAdvancePayments: roundPkr(totalAdvancePayments),
    outstandingReceivables: roundPkr(outstandingReceivables),
    totalExpenses: roundPkr(totalExpenses),
    monthlyExpenses: roundPkr(monthlyExpenses),
    netProfitLoss: roundPkr(totalRevenue - totalExpenses),
    cashNetFlow: roundPkr(totalCashCollected - totalExpenses),
    monthlySeries: Object.values(monthlyMap),
    dailySeries: Object.values(dailyMap).map((d) => ({
      date: d.date,
      revenue: roundPkr(d.revenue),
      collected: roundPkr(d.collected),
      expenses: roundPkr(d.expenses),
    })),
    expenseByCategory: Object.entries(catTotals)
      .map(([category, amount]) => ({ category, amount: roundPkr(amount) }))
      .sort((a, b) => b.amount - a.amount),
    paymentMethodBreakdown: Object.entries(methodTotals).map(([method, val]) => ({
      method,
      amount: roundPkr(val.amount),
      count: val.count,
    })),
  };
}

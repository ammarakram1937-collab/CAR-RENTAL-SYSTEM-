export type PaymentMethod = 'Cash' | 'JazzCash' | 'EasyPaisa' | 'Bank Transfer';

export type VehicleStatus =
  | 'Available'
  | 'Reserved'
  | 'Currently Rented'
  | 'Under Maintenance';

export type BookingStatus = 'Reserved' | 'Active' | 'Returned' | 'Cancelled';

export type PaymentType = 'Advance' | 'Additional' | 'Final';

export type VehicleCondition =
  | 'Excellent'
  | 'Good'
  | 'Minor Scratches'
  | 'Needs Maintenance';

export type ExpenseCategory =
  | 'Vehicle Maintenance'
  | 'Repairs'
  | 'Fuel'
  | 'Insurance'
  | 'Registration'
  | 'Office Expenses'
  | 'Other';

export type UserRole = 'owner' | 'staff' | 'pending';

export interface StaffPermissions {
  manageFleet: boolean;
  manageCustomers: boolean;
  createBookings: boolean;
  applyDiscounts: boolean;
  recordPayments: boolean;
  processReturns: boolean;
  manageExpenses: boolean;
  excelImportExport: boolean;
  viewReports: boolean;
  manageSettings: boolean;
}

export const OWNER_PERMISSIONS: StaffPermissions = {
  manageFleet: true,
  manageCustomers: true,
  createBookings: true,
  applyDiscounts: true,
  recordPayments: true,
  processReturns: true,
  manageExpenses: true,
  excelImportExport: true,
  viewReports: true,
  manageSettings: true,
};

export const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = {
  manageFleet: false,
  manageCustomers: true,
  createBookings: true,
  applyDiscounts: false,
  recordPayments: true,
  processReturns: true,
  manageExpenses: false,
  excelImportExport: false,
  viewReports: false,
  manageSettings: false,
};

export interface UserAccount {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  permissions: StaffPermissions;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Vehicle {
  id: string;
  name: string;
  brand: string;
  model: string;
  year: number;
  registrationNumber: string;
  colour?: string;
  transmission?: string;
  dailyRate: number;
  imageUrl?: string;
  description?: string;
  status: VehicleStatus;
  isArchived: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  fullName: string;
  cnic: string;
  phone: string;
  address?: string;
  notes?: string;
  totalBookings: number;
  totalBilled: number;
  totalPaid: number;
  outstandingBalance: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Booking {
  id: string;
  bookingCode: string;
  customerId: string;
  customerName: string;
  customerCnic: string;
  customerPhone: string;
  vehicleId: string;
  vehicleName: string;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleRegistration: string;
  startDateTime: string;
  expectedReturnDateTime: string;
  actualReturnDateTime?: string;
  billableDays: number;
  dailyRate: number;
  baseCharges: number;
  discountAmount: number;
  discountReason?: string;
  extraCharges: number;
  extraChargesReason?: string;
  totalCharges: number;
  advancePaid: number;
  totalPaid: number;
  remainingBalance: number;
  paymentMethod: PaymentMethod;
  status: BookingStatus;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payment {
  id: string;
  receiptCode: string;
  bookingId: string;
  bookingCode: string;
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentType: PaymentType;
  notes?: string;
  paidAt: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface VehicleReturn {
  id: string;
  bookingId: string;
  bookingCode: string;
  vehicleId: string;
  vehicleRegistration: string;
  customerId: string;
  customerName: string;
  expectedReturnDateTime: string;
  actualReturnDateTime: string;
  isLate: boolean;
  lateHours: number;
  lateDaysCharged: number;
  lateFeeAmount: number;
  damageOrExtraFee: number;
  damageNotes?: string;
  vehicleCondition: VehicleCondition;
  postReturnStatus: 'Available' | 'Under Maintenance';
  finalPaymentCollected: number;
  finalPaymentMethod: PaymentMethod;
  createdBy: string;
  createdAt?: unknown;
}

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  vehicleId?: string;
  vehicleLabel?: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

export interface BusinessSettings {
  companyName: string;
  tagline?: string;
  phone: string;
  secondaryPhone?: string;
  email?: string;
  address: string;
  city?: string;
  ntnNumber?: string;
  lateReturnGraceMinutes: number;
  lateFeeMode: 'hourly' | 'daily';
  lateHourlyRatePercent: number;
  agreementTerms: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface BookingQuoteInput {
  startDateTime: string;
  expectedReturnDateTime: string;
  dailyRate: number;
  discountAmount: number;
  discountReason?: string;
  extraCharges: number;
  extraChargesReason?: string;
  advancePaid: number;
  allowDiscounts: boolean;
}

export interface BookingQuoteResult {
  billableDays: number;
  durationHours: number;
  baseCharges: number;
  discountAmount: number;
  extraCharges: number;
  totalCharges: number;
  advancePaid: number;
  remainingBalance: number;
  isValid: boolean;
  error?: string;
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

export interface ReturnSettlementInput {
  expectedReturnDateTime: string;
  actualReturnDateTime: string;
  dailyRate: number;
  currentTotalCharges: number;
  currentTotalPaid: number;
  damageOrExtraFee: number;
  finalPaymentCollected: number;
  lateReturnGraceMinutes: number;
  lateFeeMode: 'hourly' | 'daily';
  lateHourlyRatePercent: number;
}

export interface ReturnSettlementResult {
  isLate: boolean;
  lateMinutes: number;
  lateHours: number;
  lateDaysCharged: number;
  lateFeeAmount: number;
  updatedTotalCharges: number;
  updatedTotalPaid: number;
  remainingBalanceAfterReturn: number;
  isValid: boolean;
  error?: string;
}

export interface FinancialSummary {
  totalRevenue: number;
  todaysRevenue: number;
  monthlyRevenue: number;
  totalCashCollected: number;
  todaysCashCollected: number;
  monthlyCashCollected: number;
  totalAdvancePayments: number;
  outstandingReceivables: number;
  totalExpenses: number;
  monthlyExpenses: number;
  netProfitLoss: number;
  cashNetFlow: number;
  monthlySeries: {
    month: string;
    revenue: number;
    collected: number;
    expenses: number;
    profit: number;
    bookings: number;
  }[];
  dailySeries: {
    date: string;
    revenue: number;
    collected: number;
    expenses: number;
  }[];
  expenseByCategory: {
    category: string;
    amount: number;
  }[];
  paymentMethodBreakdown: {
    method: string;
    amount: number;
    count: number;
  }[];
}

export type ExcelEntityType = 'vehicles' | 'customers' | 'bookings' | 'payments';

export interface ExcelPreviewRow {
  rowNumber: number;
  status: 'valid' | 'duplicate' | 'invalid';
  errors: string[];
  data: Record<string, unknown>;
}

export interface ExcelImportPreviewResult {
  entityType: ExcelEntityType;
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  rows: ExcelPreviewRow[];
}

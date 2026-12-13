import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  authFetch,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { FLEET_IMAGES } from '../lib/formatters';
import {
  DEFAULT_STAFF_PERMISSIONS,
  OWNER_PERMISSIONS,
  type Booking,
  type BookingExtensionResult,
  type BookingQuoteResult,
  type BusinessSettings,
  type Customer,
  type ExcelEntityType,
  type Expense,
  type Payment,
  type PaymentMethod,
  type ReturnSettlementResult,
  type StaffPermissions,
  type UserAccount,
  type Vehicle,
  type VehicleCondition,
} from '../types/domain';

export const OWNER_EMAIL = 'ammarakram1937@gmail.com';

export const DEFAULT_BUSINESS_SETTINGS: Omit<BusinessSettings, 'updatedBy' | 'updatedAt'> = {
  companyName: 'AL-MAKAH MOTORS',
  tagline: 'Executive & Reliable Car Rental Services — Pakistan',
  phone: '+92 300 5550199',
  secondaryPhone: '+92 42 35761122',
  email: 'desk@almakahmotors.pk',
  address: 'Showroom 12, Main Boulevard Gulberg III',
  city: 'Lahore, Pakistan',
  ntnNumber: '4498210-7',
  lateReturnGraceMinutes: 60,
  lateFeeMode: 'hourly',
  lateHourlyRatePercent: 10,
  agreementTerms:
    '1. The renter must hold a valid Pakistani CNIC and driving license.\n' +
    '2. Fuel level must match the dispatch condition upon vehicle return.\n' +
    '3. Traffic fines, toll taxes (M-Tag), and challans during the rental period are the renter’s responsibility.\n' +
    '4. Late returns exceeding the grace period incur overtime charges as per AL-MAKAH MOTORS policy.\n' +
    '5. The vehicle shall not be used for illegal activities, racing, or sub-leasing.\n' +
    '6. Any body damage or mechanical negligence not covered by insurance is payable by the renter.',
};

function createDocId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

function buildAuditDoc(
  uid: string,
  email: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  return {
    actorUid: uid,
    actorEmail: email || 'staff@almakahmotors.pk',
    action,
    entityType,
    entityId,
    summary: summary.slice(0, 480),
    createdAt: serverTimestamp(),
  };
}

export async function syncUserAccount(firebaseUser: User): Promise<UserAccount> {
  const ref = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Omit<UserAccount, 'id'>;
      return { id: snap.id, ...data };
    }

    const isOwnerEmail =
      (firebaseUser.email || '').toLowerCase() === OWNER_EMAIL.toLowerCase();

    const newProfile: Omit<UserAccount, 'id'> = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || '',
      displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Staff Member',
      role: isOwnerEmail ? 'owner' : 'pending',
      active: isOwnerEmail,
      permissions: isOwnerEmail ? OWNER_PERMISSIONS : DEFAULT_STAFF_PERMISSIONS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    return { id: firebaseUser.uid, ...newProfile };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export async function ensureDefaultBusinessSettings(uid: string): Promise<void> {
  const ref = doc(db, 'settings', 'business');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...DEFAULT_BUSINESS_SETTINGS,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    // Non-owner staff may not have manageSettings permission; ignore permission check on initial read
    console.warn('Settings check skipped or unavailable:', err);
  }
}

export async function saveBusinessSettings(
  uid: string,
  email: string,
  data: Omit<BusinessSettings, 'updatedBy' | 'updatedAt'>,
): Promise<void> {
  const ref = doc(db, 'settings', 'business');
  try {
    await setDoc(ref, {
      ...data,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    await setDoc(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'UPDATE_SETTINGS', 'settings', 'business', 'Updated business profile & policy rules'),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/business');
  }
}

export async function updateStaffMember(
  actorUid: string,
  actorEmail: string,
  targetUid: string,
  updates: {
    role: 'owner' | 'staff' | 'pending';
    active: boolean;
    permissions: StaffPermissions;
  },
): Promise<void> {
  const ref = doc(db, 'users', targetUid);
  try {
    await updateDoc(ref, {
      role: updates.role,
      active: updates.active,
      permissions: updates.permissions,
      updatedAt: serverTimestamp(),
    });
    await setDoc(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(
        actorUid,
        actorEmail,
        'UPDATE_STAFF_ACCESS',
        'users',
        targetUid,
        `Updated access for ${targetUid}: role=${updates.role}, active=${updates.active}`,
      ),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function createVehicle(
  uid: string,
  email: string,
  input: Omit<Vehicle, 'id' | 'isArchived' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingVehicles: Vehicle[],
): Promise<string> {
  const normalizedReg = input.registrationNumber.trim().toUpperCase();
  if (existingVehicles.some((v) => !v.isArchived && v.registrationNumber.toUpperCase() === normalizedReg)) {
    throw new Error(`A vehicle with registration number ${normalizedReg} already exists.`);
  }
  const id = createDocId('veh');
  const ref = doc(db, 'vehicles', id);
  const colour = (input.colour || '').trim();
  const transmission = (input.transmission || '').trim();
  const imageUrl = (input.imageUrl || '').trim();
  const description = (input.description || '').trim();

  const vehicleDoc: Record<string, unknown> = {
    name: input.name.trim(),
    brand: input.brand.trim(),
    model: input.model.trim(),
    year: Number(input.year),
    registrationNumber: normalizedReg,
    dailyRate: Number(input.dailyRate),
    status: input.status,
    isArchived: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (colour) vehicleDoc.colour = colour;
  if (transmission) vehicleDoc.transmission = transmission;
  if (imageUrl) vehicleDoc.imageUrl = imageUrl;
  if (description) vehicleDoc.description = description;

  try {
    const batch = writeBatch(db);
    batch.set(ref, vehicleDoc);
    batch.set(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'ADD_VEHICLE', 'vehicles', id, `Added vehicle ${input.name} (${normalizedReg})`),
    );
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `vehicles/${id}`);
  }
}

export async function updateVehicle(
  uid: string,
  email: string,
  vehicle: Vehicle,
  updates: Partial<Omit<Vehicle, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  hasActiveBooking: boolean,
): Promise<void> {
  if (
    hasActiveBooking &&
    updates.status &&
    updates.status !== vehicle.status &&
    updates.status === 'Available'
  ) {
    throw new Error('Cannot mark a currently rented vehicle as Available. Complete the Vehicle Return workflow first.');
  }

  const ref = doc(db, 'vehicles', vehicle.id);
  const cleanUpdates: Record<string, unknown> = {
    registrationNumber: (updates.registrationNumber || vehicle.registrationNumber).trim().toUpperCase(),
    updatedAt: serverTimestamp(),
  };
  if (updates.name !== undefined) cleanUpdates.name = updates.name.trim();
  if (updates.brand !== undefined) cleanUpdates.brand = updates.brand.trim();
  if (updates.model !== undefined) cleanUpdates.model = updates.model.trim();
  if (updates.year !== undefined) cleanUpdates.year = Number(updates.year);
  if (updates.dailyRate !== undefined) cleanUpdates.dailyRate = Number(updates.dailyRate);
  if (updates.status !== undefined) cleanUpdates.status = updates.status;
  if (updates.colour !== undefined) cleanUpdates.colour = updates.colour.trim();
  if (updates.transmission !== undefined) cleanUpdates.transmission = updates.transmission.trim();
  if (updates.imageUrl !== undefined) cleanUpdates.imageUrl = updates.imageUrl.trim();
  if (updates.description !== undefined) cleanUpdates.description = updates.description.trim();

  try {
    const batch = writeBatch(db);
    batch.update(ref, cleanUpdates);
    batch.set(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'UPDATE_VEHICLE', 'vehicles', vehicle.id, `Updated vehicle ${vehicle.name}`),
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${vehicle.id}`);
  }
}

export async function archiveVehicle(
  uid: string,
  email: string,
  vehicle: Vehicle,
): Promise<void> {
  if (vehicle.status === 'Currently Rented' || vehicle.status === 'Reserved') {
    throw new Error('Cannot remove a vehicle that is currently rented or reserved.');
  }
  const ref = doc(db, 'vehicles', vehicle.id);
  try {
    const batch = writeBatch(db);
    batch.update(ref, {
      isArchived: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'ARCHIVE_VEHICLE', 'vehicles', vehicle.id, `Archived vehicle ${vehicle.name} (${vehicle.registrationNumber})`),
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${vehicle.id}`);
  }
}

export async function seedSevenFleetVehicles(
  uid: string,
  email: string,
  existingVehicles: Vehicle[],
): Promise<number> {
  const initialFleet: Omit<Vehicle, 'id' | 'isArchived' | 'createdBy' | 'createdAt' | 'updatedAt'>[] = [
    {
      name: 'Toyota Corolla Altis 1.6',
      brand: 'Toyota',
      model: 'Corolla Altis',
      year: 2023,
      registrationNumber: 'LEA-23-4510',
      dailyRate: 8500,
      imageUrl: FLEET_IMAGES.sedan,
      description: 'White automatic 1.6L executive sedan with chilled AC and leatherette seats.',
      status: 'Available',
    },
    {
      name: 'Honda Civic RS Turbo',
      brand: 'Honda',
      model: 'Civic RS',
      year: 2024,
      registrationNumber: 'ICT-24-8821',
      dailyRate: 14000,
      imageUrl: FLEET_IMAGES.sedan,
      description: 'Top-variant executive turbo sedan for corporate & VIP travel.',
      status: 'Available',
    },
    {
      name: 'Toyota Fortuner Legender',
      brand: 'Toyota',
      model: 'Fortuner',
      year: 2023,
      registrationNumber: 'LHR-23-1104',
      dailyRate: 28000,
      imageUrl: FLEET_IMAGES.suv,
      description: 'Pearl white 4x4 7-seater luxury SUV ideal for northern areas and protocol.',
      status: 'Available',
    },
    {
      name: 'Toyota Yaris ATIV X',
      brand: 'Toyota',
      model: 'Yaris',
      year: 2023,
      registrationNumber: 'LED-23-7740',
      dailyRate: 7000,
      imageUrl: FLEET_IMAGES.compact,
      description: 'Economical 1.5L automatic compact sedan for city and motorway trips.',
      status: 'Available',
    },
    {
      name: 'Kia Sportage AWD',
      brand: 'Kia',
      model: 'Sportage',
      year: 2022,
      registrationNumber: 'LHR-22-9032',
      dailyRate: 16500,
      imageUrl: FLEET_IMAGES.suv,
      description: 'All-wheel-drive crossover SUV with panoramic sunroof.',
      status: 'Available',
    },
    {
      name: 'Suzuki Alto VXL AGS',
      brand: 'Suzuki',
      model: 'Alto',
      year: 2024,
      registrationNumber: 'LEB-24-3318',
      dailyRate: 4500,
      imageUrl: FLEET_IMAGES.compact,
      description: 'Fuel-efficient automatic hatchback for daily urban commutes.',
      status: 'Available',
    },
    {
      name: 'Hyundai Elantra GLS',
      brand: 'Hyundai',
      model: 'Elantra',
      year: 2023,
      registrationNumber: 'ICT-23-6190',
      dailyRate: 13500,
      imageUrl: FLEET_IMAGES.sedan,
      description: 'Refined 2.0L executive sedan with sunroof and cruise control.',
      status: 'Available',
    },
  ];

  const existingRegs = new Set(existingVehicles.map((v) => v.registrationNumber.toUpperCase()));
  const batch = writeBatch(db);
  let added = 0;

  for (const car of initialFleet) {
    if (existingRegs.has(car.registrationNumber)) continue;
    const id = createDocId('veh');
    batch.set(doc(db, 'vehicles', id), {
      ...car,
      isArchived: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    added++;
  }

  if (added === 0) return 0;

  batch.set(
    doc(db, 'audit_logs', createDocId('log')),
    buildAuditDoc(uid, email, 'SEED_FLEET', 'vehicles', 'fleet_7', `Imported ${added} AL-MAKAH MOTORS fleet vehicles`),
  );
  await batch.commit();
  return added;
}

export async function createCustomer(
  uid: string,
  email: string,
  input: { fullName: string; cnic: string; phone: string; address?: string; notes?: string },
  existingCustomers: Customer[],
): Promise<string> {
  const cnic = input.cnic.trim();
  const duplicate = existingCustomers.find((c) => c.cnic.trim() === cnic);
  if (duplicate) {
    throw new Error(`Customer already registered under CNIC ${cnic} (${duplicate.fullName}).`);
  }
  const id = createDocId('cust');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'customers', id), {
      fullName: input.fullName.trim(),
      cnic,
      phone: input.phone.trim(),
      address: (input.address || '').trim(),
      notes: (input.notes || '').trim(),
      totalBookings: 0,
      totalBilled: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'CREATE_CUSTOMER', 'customers', id, `Registered customer ${input.fullName} (${cnic})`),
    );
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `customers/${id}`);
  }
}

export async function updateCustomer(
  uid: string,
  email: string,
  customer: Customer,
  updates: { fullName: string; cnic: string; phone: string; address?: string; notes?: string },
  existingCustomers: Customer[],
): Promise<void> {
  const cnic = updates.cnic.trim();
  const duplicate = existingCustomers.find((c) => c.id !== customer.id && c.cnic.trim() === cnic);
  if (duplicate) {
    throw new Error(`Another customer (${duplicate.fullName}) already uses CNIC ${cnic}.`);
  }
  const ref = doc(db, 'customers', customer.id);
  try {
    const batch = writeBatch(db);
    batch.update(ref, {
      fullName: updates.fullName.trim(),
      cnic,
      phone: updates.phone.trim(),
      address: (updates.address || '').trim(),
      notes: (updates.notes || '').trim(),
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'UPDATE_CUSTOMER', 'customers', customer.id, `Updated customer ${updates.fullName}`),
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${customer.id}`);
  }
}

export interface CreateBookingPayload {
  existingCustomerId?: string;
  customerName: string;
  customerCnic: string;
  customerPhone: string;
  customerAddress: string;
  vehicle: Vehicle;
  startDateTime: string;
  expectedReturnDateTime: string;
  discountAmount: number;
  discountReason?: string;
  extraCharges: number;
  extraChargesReason?: string;
  advancePaid: number;
  paymentMethod: PaymentMethod;
  bookingStatus: 'Active' | 'Reserved';
  notes?: string;
  allowDiscounts: boolean;
  existingBookings: Booking[];
  existingCustomers: Customer[];
}

export async function createBookingTransaction(
  uid: string,
  email: string,
  payload: CreateBookingPayload,
): Promise<{ bookingId: string; bookingCode: string; receiptCode?: string }> {
  const trimmedAddress = typeof payload.customerAddress === 'string' ? payload.customerAddress.trim() : '';
  if (!trimmedAddress) {
    throw new Error('Customer address is required and cannot be empty or spaces only.');
  }

  // 1. Authoritative backend calculation, address validation & overlap check
  const calcRes = await authFetch('/api/calculations/booking', {
    method: 'POST',
    body: JSON.stringify({
      requireCustomerAddress: true,
      customerAddress: payload.customerAddress,
      vehicleId: payload.vehicle.id,
      existingBookings: payload.existingBookings.map((b) => ({
        id: b.id,
        bookingCode: b.bookingCode,
        vehicleId: b.vehicleId,
        startDateTime: b.startDateTime,
        expectedReturnDateTime: b.expectedReturnDateTime,
        status: b.status,
      })),
      quoteInput: {
        startDateTime: payload.startDateTime,
        expectedReturnDateTime: payload.expectedReturnDateTime,
        dailyRate: payload.vehicle.dailyRate,
        discountAmount: payload.discountAmount,
        discountReason: payload.discountReason,
        extraCharges: payload.extraCharges,
        extraChargesReason: payload.extraChargesReason,
        advancePaid: payload.advancePaid,
        allowDiscounts: payload.allowDiscounts,
      },
    }),
  });

  const calcJson = (await calcRes.json()) as {
    quote?: BookingQuoteResult;
    overlap?: { hasOverlap: boolean; conflictingBookingCode?: string };
    error?: string;
  };

  if (!calcRes.ok || !calcJson.quote) {
    throw new Error(calcJson.error || 'Failed to validate booking calculation.');
  }
  if (!calcJson.quote.isValid) {
    throw new Error(calcJson.quote.error || 'Invalid booking financial parameters.');
  }
  if (calcJson.overlap?.hasOverlap) {
    throw new Error(
      `Vehicle ${payload.vehicle.registrationNumber} already has an overlapping booking (${calcJson.overlap.conflictingBookingCode}).`,
    );
  }

  const quote = calcJson.quote;
  const bookingId = createDocId('bkg');
  const paymentId = createDocId('pay');

  // Resolve existing customer by ID or CNIC to prevent duplicates
  const matchedCustomer =
    (payload.existingCustomerId
      ? payload.existingCustomers.find((c) => c.id === payload.existingCustomerId)
      : undefined) ||
    payload.existingCustomers.find((c) => c.cnic.trim() === payload.customerCnic.trim());

  const customerId = matchedCustomer ? matchedCustomer.id : createDocId('cust');

  try {
    const result = await runTransaction(db, async (tx) => {
      const vehRef = doc(db, 'vehicles', payload.vehicle.id);
      const vehSnap = await tx.get(vehRef);
      if (!vehSnap.exists()) {
        throw new Error('Selected vehicle was not found.');
      }
      const vehData = vehSnap.data() as Vehicle;
      if (vehData.isArchived || vehData.status === 'Under Maintenance') {
        throw new Error('Selected vehicle is under maintenance or archived.');
      }
      if (payload.bookingStatus === 'Active' && vehData.status === 'Currently Rented') {
        throw new Error('Vehicle is currently rented out and cannot be dispatched simultaneously.');
      }

      const bkgCounterRef = doc(db, 'counters', 'bookings');
      const bkgCounterSnap = await tx.get(bkgCounterRef);
      const nextBkgSeq = bkgCounterSnap.exists() ? (bkgCounterSnap.data().seq as number) + 1 : 1;

      let nextPaySeq = 0;
      const payCounterRef = doc(db, 'counters', 'payments');
      if (quote.advancePaid > 0) {
        const payCounterSnap = await tx.get(payCounterRef);
        nextPaySeq = payCounterSnap.exists() ? (payCounterSnap.data().seq as number) + 1 : 1;
      }

      const custRef = doc(db, 'customers', customerId);
      const custSnap = await tx.get(custRef);

      const year = new Date().getFullYear();
      const bookingCode = `AMM-${year}-${String(nextBkgSeq).padStart(4, '0')}`;
      const receiptCode = quote.advancePaid > 0 ? `RCP-${year}-${String(nextPaySeq).padStart(4, '0')}` : undefined;

      // Write counter(s)
      tx.set(bkgCounterRef, { seq: nextBkgSeq, updatedAt: serverTimestamp() });
      if (quote.advancePaid > 0) {
        tx.set(payCounterRef, { seq: nextPaySeq, updatedAt: serverTimestamp() });
      }

      // Create or update customer
      if (custSnap.exists()) {
        const prev = custSnap.data() as Customer;
        tx.update(custRef, {
          totalBookings: (prev.totalBookings || 0) + 1,
          totalBilled: (prev.totalBilled || 0) + quote.totalCharges,
          totalPaid: (prev.totalPaid || 0) + quote.advancePaid,
          outstandingBalance: Math.max(0, (prev.outstandingBalance || 0) + quote.remainingBalance),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(custRef, {
          fullName: payload.customerName.trim(),
          cnic: payload.customerCnic.trim(),
          phone: payload.customerPhone.trim(),
          address: (payload.customerAddress || '').trim(),
          totalBookings: 1,
          totalBilled: quote.totalCharges,
          totalPaid: quote.advancePaid,
          outstandingBalance: quote.remainingBalance,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Create booking with immutable vehicle/customer snapshot
      tx.set(doc(db, 'bookings', bookingId), {
        bookingCode,
        customerId,
        customerName: payload.customerName.trim(),
        customerCnic: payload.customerCnic.trim(),
        customerPhone: payload.customerPhone.trim(),
        vehicleId: payload.vehicle.id,
        vehicleName: payload.vehicle.name,
        vehicleBrand: payload.vehicle.brand,
        vehicleModel: payload.vehicle.model,
        vehicleRegistration: payload.vehicle.registrationNumber,
        startDateTime: payload.startDateTime,
        expectedReturnDateTime: payload.expectedReturnDateTime,
        billableDays: quote.billableDays,
        dailyRate: payload.vehicle.dailyRate,
        baseCharges: quote.baseCharges,
        discountAmount: quote.discountAmount,
        discountReason: (payload.discountReason || '').trim(),
        extraCharges: quote.extraCharges,
        extraChargesReason: (payload.extraChargesReason || '').trim(),
        totalCharges: quote.totalCharges,
        advancePaid: quote.advancePaid,
        totalPaid: quote.advancePaid,
        remainingBalance: quote.remainingBalance,
        paymentMethod: payload.paymentMethod,
        status: payload.bookingStatus,
        notes: (payload.notes || '').trim(),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Update vehicle status
      const nextVehicleStatus =
        payload.bookingStatus === 'Active'
          ? 'Currently Rented'
          : vehData.status === 'Available'
            ? 'Reserved'
            : vehData.status;

      tx.update(vehRef, {
        status: nextVehicleStatus,
        updatedAt: serverTimestamp(),
      });

      // Create advance payment ledger record if > 0
      if (quote.advancePaid > 0 && receiptCode) {
        tx.set(doc(db, 'payments', paymentId), {
          receiptCode,
          bookingId,
          bookingCode,
          customerId,
          customerName: payload.customerName.trim(),
          amount: quote.advancePaid,
          paymentMethod: payload.paymentMethod,
          paymentType: 'Advance',
          notes: 'Advance payment at booking creation',
          paidAt: new Date().toISOString().slice(0, 16),
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'audit_logs', createDocId('log')),
        buildAuditDoc(
          uid,
          email,
          'CREATE_BOOKING',
          'bookings',
          bookingId,
          `Created ${bookingCode} for ${payload.customerName} (${payload.vehicle.registrationNumber}) · Total PKR ${quote.totalCharges}`,
        ),
      );

      return { bookingId, bookingCode, receiptCode };
    });

    return result;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `bookings/${bookingId}`);
  }
}

export async function recordAdditionalPayment(
  uid: string,
  email: string,
  booking: Booking,
  input: {
    amount: number;
    paymentMethod: PaymentMethod;
    paymentType: 'Additional' | 'Final';
    notes?: string;
    paidAt: string;
  },
): Promise<{ paymentId: string; receiptCode: string }> {
  const amount = Math.round(Number(input.amount) || 0);
  if (amount <= 0) {
    throw new Error('Payment amount must be greater than PKR 0.');
  }
  if (amount > booking.remainingBalance) {
    throw new Error(`Amount exceeds remaining booking balance of PKR ${booking.remainingBalance.toLocaleString()}.`);
  }

  const paymentId = createDocId('pay');

  try {
    return await runTransaction(db, async (tx) => {
      const bkgRef = doc(db, 'bookings', booking.id);
      const bkgSnap = await tx.get(bkgRef);
      if (!bkgSnap.exists()) throw new Error('Linked booking not found.');
      const bkg = bkgSnap.data() as Booking;

      const custRef = doc(db, 'customers', booking.customerId);
      const custSnap = await tx.get(custRef);

      const payCounterRef = doc(db, 'counters', 'payments');
      const payCounterSnap = await tx.get(payCounterRef);
      const nextPaySeq = payCounterSnap.exists() ? (payCounterSnap.data().seq as number) + 1 : 1;
      const receiptCode = `RCP-${new Date().getFullYear()}-${String(nextPaySeq).padStart(4, '0')}`;

      const newTotalPaid = bkg.totalPaid + amount;
      const newRemaining = Math.max(0, bkg.totalCharges - newTotalPaid);

      tx.set(payCounterRef, { seq: nextPaySeq, updatedAt: serverTimestamp() });
      tx.set(doc(db, 'payments', paymentId), {
        receiptCode,
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        customerId: booking.customerId,
        customerName: booking.customerName,
        amount,
        paymentMethod: input.paymentMethod,
        paymentType: input.paymentType,
        notes: (input.notes || '').trim(),
        paidAt: input.paidAt,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });

      tx.update(bkgRef, {
        totalPaid: newTotalPaid,
        remainingBalance: newRemaining,
        updatedAt: serverTimestamp(),
      });

      if (custSnap.exists()) {
        const cust = custSnap.data() as Customer;
        tx.update(custRef, {
          totalPaid: (cust.totalPaid || 0) + amount,
          outstandingBalance: Math.max(0, (cust.outstandingBalance || 0) - amount),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'audit_logs', createDocId('log')),
        buildAuditDoc(
          uid,
          email,
          'RECORD_PAYMENT',
          'payments',
          paymentId,
          `Recorded ${receiptCode} (PKR ${amount} via ${input.paymentMethod}) for ${booking.bookingCode}`,
        ),
      );

      return { paymentId, receiptCode };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function processVehicleReturnTransaction(
  uid: string,
  email: string,
  booking: Booking,
  settings: BusinessSettings,
  input: {
    actualReturnDateTime: string;
    damageOrExtraFee: number;
    damageNotes?: string;
    vehicleCondition: VehicleCondition;
    postReturnStatus: 'Available' | 'Under Maintenance';
    finalPaymentCollected: number;
    finalPaymentMethod: PaymentMethod;
  },
): Promise<{ returnId: string; receiptCode?: string }> {
  const calcRes = await authFetch('/api/calculations/return', {
    method: 'POST',
    body: JSON.stringify({
      expectedReturnDateTime: booking.expectedReturnDateTime,
      actualReturnDateTime: input.actualReturnDateTime,
      dailyRate: booking.dailyRate,
      currentTotalCharges: booking.totalCharges,
      currentTotalPaid: booking.totalPaid,
      damageOrExtraFee: input.damageOrExtraFee,
      finalPaymentCollected: input.finalPaymentCollected,
      lateReturnGraceMinutes: settings.lateReturnGraceMinutes,
      lateFeeMode: settings.lateFeeMode,
      lateHourlyRatePercent: settings.lateHourlyRatePercent,
    }),
  });

  const calcJson = (await calcRes.json()) as { settlement?: ReturnSettlementResult; error?: string };
  if (!calcRes.ok || !calcJson.settlement) {
    throw new Error(calcJson.error || 'Failed to calculate return settlement.');
  }
  if (!calcJson.settlement.isValid) {
    throw new Error(calcJson.settlement.error || 'Invalid return settlement amounts.');
  }

  const s = calcJson.settlement;
  const returnId = createDocId('ret');
  const paymentId = createDocId('pay');

  try {
    return await runTransaction(db, async (tx) => {
      const bkgRef = doc(db, 'bookings', booking.id);
      const bkgSnap = await tx.get(bkgRef);
      if (!bkgSnap.exists()) throw new Error('Booking not found.');
      const bkg = bkgSnap.data() as Booking;
      if (bkg.status === 'Returned' || bkg.status === 'Cancelled') {
        throw new Error(`Booking ${bkg.bookingCode} is already ${bkg.status}.`);
      }

      const vehRef = doc(db, 'vehicles', booking.vehicleId);
      const vehSnap = await tx.get(vehRef);
      const custRef = doc(db, 'customers', booking.customerId);
      const custSnap = await tx.get(custRef);

      let receiptCode: string | undefined;
      if (input.finalPaymentCollected > 0) {
        const payCounterRef = doc(db, 'counters', 'payments');
        const payCounterSnap = await tx.get(payCounterRef);
        const nextPaySeq = payCounterSnap.exists() ? (payCounterSnap.data().seq as number) + 1 : 1;
        receiptCode = `RCP-${new Date().getFullYear()}-${String(nextPaySeq).padStart(4, '0')}`;
        tx.set(payCounterRef, { seq: nextPaySeq, updatedAt: serverTimestamp() });

        tx.set(doc(db, 'payments', paymentId), {
          receiptCode,
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          customerId: booking.customerId,
          customerName: booking.customerName,
          amount: input.finalPaymentCollected,
          paymentMethod: input.finalPaymentMethod,
          paymentType: 'Final',
          notes: 'Final settlement at vehicle return',
          paidAt: input.actualReturnDateTime,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'vehicle_returns', returnId), {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        vehicleId: booking.vehicleId,
        vehicleRegistration: booking.vehicleRegistration,
        customerId: booking.customerId,
        customerName: booking.customerName,
        expectedReturnDateTime: booking.expectedReturnDateTime,
        actualReturnDateTime: input.actualReturnDateTime,
        isLate: s.isLate,
        lateHours: s.lateHours,
        lateDaysCharged: s.lateDaysCharged,
        lateFeeAmount: s.lateFeeAmount,
        damageOrExtraFee: input.damageOrExtraFee,
        damageNotes: (input.damageNotes || '').trim(),
        vehicleCondition: input.vehicleCondition,
        postReturnStatus: input.postReturnStatus,
        finalPaymentCollected: input.finalPaymentCollected,
        finalPaymentMethod: input.finalPaymentMethod,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });

      const additionalFees = s.lateFeeAmount + input.damageOrExtraFee;
      const extraReasonParts = [
        bkg.extraChargesReason,
        s.lateFeeAmount > 0 ? `Late return fee (${s.lateHours}h): PKR ${s.lateFeeAmount}` : '',
        input.damageOrExtraFee > 0 ? `Inspection fee (${input.damageNotes || input.vehicleCondition}): PKR ${input.damageOrExtraFee}` : '',
      ].filter(Boolean);

      tx.update(bkgRef, {
        actualReturnDateTime: input.actualReturnDateTime,
        extraCharges: (bkg.extraCharges || 0) + additionalFees,
        extraChargesReason: extraReasonParts.join(' | ').slice(0, 290),
        totalCharges: s.updatedTotalCharges,
        totalPaid: s.updatedTotalPaid,
        remainingBalance: s.remainingBalanceAfterReturn,
        status: 'Returned',
        updatedAt: serverTimestamp(),
      });

      if (vehSnap.exists()) {
        tx.update(vehRef, {
          status: input.postReturnStatus,
          updatedAt: serverTimestamp(),
        });
      }

      if (custSnap.exists()) {
        const cust = custSnap.data() as Customer;
        const deltaBilled = s.updatedTotalCharges - bkg.totalCharges;
        const newBilled = (cust.totalBilled || 0) + deltaBilled;
        const newPaid = (cust.totalPaid || 0) + input.finalPaymentCollected;
        tx.update(custRef, {
          totalBilled: newBilled,
          totalPaid: newPaid,
          outstandingBalance: Math.max(0, newBilled - newPaid),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'audit_logs', createDocId('log')),
        buildAuditDoc(
          uid,
          email,
          'VEHICLE_RETURN',
          'vehicle_returns',
          returnId,
          `Processed return for ${booking.bookingCode} (${booking.vehicleRegistration}) -> ${input.postReturnStatus}`,
        ),
      );

      return { returnId, receiptCode };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `vehicle_returns/${returnId}`);
  }
}

export async function dispatchReservedBooking(
  uid: string,
  email: string,
  booking: Booking,
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const bkgRef = doc(db, 'bookings', booking.id);
      const vehRef = doc(db, 'vehicles', booking.vehicleId);
      const vehSnap = await tx.get(vehRef);
      if (vehSnap.exists() && (vehSnap.data() as Vehicle).status === 'Currently Rented') {
        throw new Error('Vehicle is still marked Currently Rented. Complete the prior return first.');
      }
      tx.update(bkgRef, { status: 'Active', updatedAt: serverTimestamp() });
      if (vehSnap.exists()) {
        tx.update(vehRef, { status: 'Currently Rented', updatedAt: serverTimestamp() });
      }
      tx.set(
        doc(db, 'audit_logs', createDocId('log')),
        buildAuditDoc(uid, email, 'DISPATCH_BOOKING', 'bookings', booking.id, `Dispatched reserved booking ${booking.bookingCode}`),
      );
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

export interface UpdateBookingAgreementInput {
  revisedExpectedReturnDateTime: string;
  additionalExtraCharges: number;
  additionalExtraChargesReason?: string;
  additionalPaymentAmount: number;
  paymentMethod: PaymentMethod;
  extensionNotes?: string;
  existingBookings: Booking[];
}

export async function updateBookingAgreementTransaction(
  uid: string,
  email: string,
  booking: Booking,
  input: UpdateBookingAgreementInput,
): Promise<{ updatedBooking: Booking; newPayment?: Payment }> {
  if (booking.status !== 'Active' && booking.status !== 'Reserved') {
    throw new Error(`Only Active or Reserved bookings can be updated (current status: ${booking.status}).`);
  }

  const calcRes = await authFetch('/api/calculations/booking-extension', {
    method: 'POST',
    body: JSON.stringify({
      bookingId: booking.id,
      vehicleId: booking.vehicleId,
      startDateTime: booking.startDateTime,
      originalExpectedReturnDateTime: booking.expectedReturnDateTime,
      revisedExpectedReturnDateTime: input.revisedExpectedReturnDateTime,
      originalBillableDays: booking.billableDays,
      dailyRate: booking.dailyRate,
      originalBaseCharges: booking.baseCharges,
      discountAmount: booking.discountAmount,
      discountReason: booking.discountReason,
      existingExtraCharges: booking.extraCharges,
      existingExtraChargesReason: booking.extraChargesReason,
      additionalExtraCharges: input.additionalExtraCharges,
      additionalExtraChargesReason: input.additionalExtraChargesReason,
      currentTotalPaid: booking.totalPaid,
      additionalPaymentAmount: input.additionalPaymentAmount,
      existingBookings: input.existingBookings.map((b) => ({
        id: b.id,
        bookingCode: b.bookingCode,
        vehicleId: b.vehicleId,
        startDateTime: b.startDateTime,
        expectedReturnDateTime: b.expectedReturnDateTime,
        status: b.status,
      })),
    }),
  });

  const calcJson = (await calcRes.json()) as {
    extension?: BookingExtensionResult;
    error?: string;
  };

  if (!calcRes.ok || !calcJson.extension) {
    throw new Error(calcJson.error || 'Failed to validate agreement update.');
  }

  const ext = calcJson.extension;
  if (ext.hasOverlap) {
    throw new Error(
      `Revised return period conflicts with existing reservation ${ext.conflictingBookingCode}. Cannot approve extension.`,
    );
  }
  if (!ext.isValid) {
    throw new Error(ext.error || 'Invalid agreement extension values.');
  }

  const paymentId = createDocId('pay');
  const paidAtNow = new Date().toISOString().slice(0, 16);

  try {
    return await runTransaction(db, async (tx) => {
      const bkgRef = doc(db, 'bookings', booking.id);
      const bkgSnap = await tx.get(bkgRef);
      if (!bkgSnap.exists()) {
        throw new Error('Booking record was not found.');
      }
      const current = bkgSnap.data() as Booking;
      if (current.status !== 'Active' && current.status !== 'Reserved') {
        throw new Error(`Booking ${current.bookingCode} is ${current.status} and cannot be updated.`);
      }

      const custRef = doc(db, 'customers', current.customerId);
      const custSnap = await tx.get(custRef);

      let newPayment: Payment | undefined;
      if (ext.additionalPaymentAmount > 0) {
        const payCounterRef = doc(db, 'counters', 'payments');
        const payCounterSnap = await tx.get(payCounterRef);
        const nextPaySeq = payCounterSnap.exists() ? (payCounterSnap.data().seq as number) + 1 : 1;
        const receiptCode = `RCP-${new Date().getFullYear()}-${String(nextPaySeq).padStart(4, '0')}`;
        const paymentType: Payment['paymentType'] =
          ext.updatedRemainingBalance === 0 ? 'Final' : 'Additional';
        const paymentNote = `Agreement extension payment (${current.bookingCode}, +${ext.additionalDays} × 12h period(s))`;

        tx.set(payCounterRef, { seq: nextPaySeq, updatedAt: serverTimestamp() });
        tx.set(doc(db, 'payments', paymentId), {
          receiptCode,
          bookingId: booking.id,
          bookingCode: current.bookingCode,
          customerId: current.customerId,
          customerName: current.customerName,
          amount: ext.additionalPaymentAmount,
          paymentMethod: input.paymentMethod,
          paymentType,
          notes: paymentNote,
          paidAt: paidAtNow,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        newPayment = {
          id: paymentId,
          receiptCode,
          bookingId: booking.id,
          bookingCode: current.bookingCode,
          customerId: current.customerId,
          customerName: current.customerName,
          amount: ext.additionalPaymentAmount,
          paymentMethod: input.paymentMethod,
          paymentType,
          notes: paymentNote,
          paidAt: paidAtNow,
          createdBy: uid,
        };
      }

      const trimmedExtNote = (input.extensionNotes || '').trim();
      const baseNotes = (current.notes || '').trim();
      const combinedNotes = [baseNotes, trimmedExtNote ? `Extension: ${trimmedExtNote}` : '']
        .filter(Boolean)
        .join(' | ')
        .slice(0, 500);

      const safeExtraReason = (ext.updatedExtraChargesReason || '').slice(0, 300);
      const nextPaymentMethod =
        ext.additionalPaymentAmount > 0 ? input.paymentMethod : current.paymentMethod;

      tx.update(bkgRef, {
        expectedReturnDateTime: input.revisedExpectedReturnDateTime,
        billableDays: ext.updatedBillableDays,
        baseCharges: ext.updatedBaseCharges,
        extraCharges: ext.updatedExtraCharges,
        extraChargesReason: safeExtraReason,
        totalCharges: ext.updatedTotalCharges,
        totalPaid: ext.updatedTotalPaid,
        remainingBalance: ext.updatedRemainingBalance,
        paymentMethod: nextPaymentMethod,
        notes: combinedNotes,
        updatedAt: serverTimestamp(),
      });

      if (custSnap.exists()) {
        const cust = custSnap.data() as Customer;
        const deltaBilled = ext.updatedTotalCharges - (current.totalCharges || 0);
        const nextBilled = Math.max(0, (cust.totalBilled || 0) + deltaBilled);
        const nextPaid = Math.max(0, (cust.totalPaid || 0) + ext.additionalPaymentAmount);
        tx.update(custRef, {
          totalBilled: nextBilled,
          totalPaid: nextPaid,
          outstandingBalance: Math.max(0, nextBilled - nextPaid),
          updatedAt: serverTimestamp(),
        });
      }

      // Preserve immutable original agreement snapshot in audit_logs for historical reference
      tx.set(
        doc(db, 'audit_logs', createDocId('log')),
        buildAuditDoc(
          uid,
          email,
          'UPDATE_AGREEMENT',
          'bookings',
          booking.id,
          `Updated ${current.bookingCode} (${current.vehicleRegistration}) | Original: return ${current.expectedReturnDateTime}, ${current.billableDays}d, PKR ${current.totalCharges}, paid PKR ${current.totalPaid} | Revised: return ${input.revisedExpectedReturnDateTime}, ${ext.updatedBillableDays}d, PKR ${ext.updatedTotalCharges}, paid PKR ${ext.updatedTotalPaid}, bal PKR ${ext.updatedRemainingBalance}`,
        ),
      );

      const updatedBooking: Booking = {
        ...current,
        id: booking.id,
        expectedReturnDateTime: input.revisedExpectedReturnDateTime,
        billableDays: ext.updatedBillableDays,
        baseCharges: ext.updatedBaseCharges,
        extraCharges: ext.updatedExtraCharges,
        extraChargesReason: safeExtraReason,
        totalCharges: ext.updatedTotalCharges,
        totalPaid: ext.updatedTotalPaid,
        remainingBalance: ext.updatedRemainingBalance,
        paymentMethod: nextPaymentMethod,
        notes: combinedNotes,
      };

      return { updatedBooking, newPayment };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

export async function createExpenseRecord(
  uid: string,
  email: string,
  input: Omit<Expense, 'id' | 'createdBy' | 'createdAt'>,
): Promise<string> {
  const id = createDocId('exp');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'expenses', id), {
      title: input.title.trim(),
      category: input.category,
      amount: Math.round(Number(input.amount) || 0),
      expenseDate: input.expenseDate,
      vehicleId: input.vehicleId || '',
      vehicleLabel: input.vehicleLabel || '',
      notes: (input.notes || '').trim(),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'CREATE_EXPENSE', 'expenses', id, `Recorded expense "${input.title}" (PKR ${input.amount})`),
    );
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
  }
}

export async function commitExcelImportRows(
  uid: string,
  email: string,
  entityType: ExcelEntityType,
  validRows: Record<string, unknown>[],
  existingCustomers: Customer[],
): Promise<number> {
  if (validRows.length === 0) return 0;

  // Chunk into batches of 150 operations (safe below Firestore 500-op batch cap)
  const chunkSize = 120;
  let imported = 0;

  for (let i = 0; i < validRows.length; i += chunkSize) {
    const slice = validRows.slice(i, i + chunkSize);
    const batch = writeBatch(db);

    for (const row of slice) {
      if (entityType === 'vehicles') {
        const id = createDocId('veh');
        batch.set(doc(db, 'vehicles', id), {
          name: String(row.name),
          brand: String(row.brand),
          model: String(row.model),
          year: Number(row.year),
          registrationNumber: String(row.registrationNumber).toUpperCase(),
          dailyRate: Number(row.dailyRate),
          description: String(row.description || ''),
          status: row.status,
          isArchived: false,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        imported++;
      } else if (entityType === 'customers') {
        const id = createDocId('cust');
        batch.set(doc(db, 'customers', id), {
          fullName: String(row.fullName),
          cnic: String(row.cnic),
          phone: String(row.phone),
          address: String(row.address || ''),
          notes: String(row.notes || ''),
          totalBookings: 0,
          totalBilled: 0,
          totalPaid: 0,
          outstandingBalance: 0,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        imported++;
      } else if (entityType === 'bookings') {
        const bkgId = createDocId('bkg');
        const cnic = String(row.customerCnic);
        const existingCust = existingCustomers.find((c) => c.cnic === cnic);
        const custId = existingCust ? existingCust.id : createDocId('cust');
        const totalCharges = Number(row.totalCharges) || 0;
        const advancePaid = Number(row.advancePaid) || 0;
        const remainingBalance = Math.max(0, totalCharges - advancePaid);

        if (!existingCust) {
          batch.set(doc(db, 'customers', custId), {
            fullName: String(row.customerName),
            cnic,
            phone: String(row.customerPhone),
            address: '',
            totalBookings: 1,
            totalBilled: totalCharges,
            totalPaid: advancePaid,
            outstandingBalance: remainingBalance,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(doc(db, 'customers', custId), {
            totalBookings: (existingCust.totalBookings || 0) + 1,
            totalBilled: (existingCust.totalBilled || 0) + totalCharges,
            totalPaid: (existingCust.totalPaid || 0) + advancePaid,
            outstandingBalance: (existingCust.outstandingBalance || 0) + remainingBalance,
            updatedAt: serverTimestamp(),
          });
        }

        batch.set(doc(db, 'bookings', bkgId), {
          bookingCode: String(row.bookingCode),
          customerId: custId,
          customerName: String(row.customerName),
          customerCnic: cnic,
          customerPhone: String(row.customerPhone),
          vehicleId: String(row.vehicleId),
          vehicleName: String(row.vehicleName),
          vehicleBrand: String(row.vehicleBrand),
          vehicleModel: String(row.vehicleModel),
          vehicleRegistration: String(row.vehicleRegistration),
          startDateTime: String(row.startDateTime),
          expectedReturnDateTime: String(row.expectedReturnDateTime),
          billableDays: Number(row.billableDays) || 1,
          dailyRate: Number(row.dailyRate) || 0,
          baseCharges: Number(row.baseCharges) || 0,
          discountAmount: Number(row.discountAmount) || 0,
          extraCharges: Number(row.extraCharges) || 0,
          totalCharges,
          advancePaid,
          totalPaid: advancePaid,
          remainingBalance,
          paymentMethod: row.paymentMethod as PaymentMethod,
          status: row.status,
          notes: 'Imported via Excel ledger',
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (advancePaid > 0) {
          const payId = createDocId('pay');
          batch.set(doc(db, 'payments', payId), {
            receiptCode: `RCP-IMP-${String(Math.floor(1000 + Math.random() * 9000))}`,
            bookingId: bkgId,
            bookingCode: String(row.bookingCode),
            customerId: custId,
            customerName: String(row.customerName),
            amount: advancePaid,
            paymentMethod: row.paymentMethod as PaymentMethod,
            paymentType: 'Advance',
            notes: 'Imported with booking record',
            paidAt: String(row.startDateTime),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }
        imported++;
      } else {
        const payId = createDocId('pay');
        batch.set(doc(db, 'payments', payId), {
          receiptCode: String(row.receiptCode),
          bookingId: String(row.bookingId),
          bookingCode: String(row.bookingCode),
          customerId: String(row.customerId),
          customerName: String(row.customerName),
          amount: Number(row.amount),
          paymentMethod: row.paymentMethod as PaymentMethod,
          paymentType: row.paymentType,
          notes: String(row.notes || ''),
          paidAt: String(row.paidAt),
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
        imported++;
      }
    }

    batch.set(
      doc(db, 'audit_logs', createDocId('log')),
      buildAuditDoc(uid, email, 'EXCEL_IMPORT', entityType, `batch_${i}`, `Imported ${slice.length} ${entityType} records via Excel`),
    );

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, entityType);
    }
  }

  return imported;
}

export async function exportBackupJson(data: Record<string, unknown>): Promise<void> {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `AL-MAKAH_MOTORS_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function createCollectionRef(name: string) {
  return collection(db, name);
}

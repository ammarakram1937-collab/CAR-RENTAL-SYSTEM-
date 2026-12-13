import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  auth,
  authFetch,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  DEFAULT_BUSINESS_SETTINGS,
  ensureDefaultBusinessSettings,
  syncUserAccount,
} from '../services/rentalService';
import type {
  AuditLog,
  Booking,
  BusinessSettings,
  Customer,
  Expense,
  FinancialSummary,
  Payment,
  UserAccount,
  Vehicle,
  VehicleReturn,
} from '../types/domain';

export interface RentalStoreState {
  authReady: boolean;
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  loadingData: boolean;
  dataError: string | null;
  vehicles: Vehicle[];
  customers: Customer[];
  bookings: Booking[];
  payments: Payment[];
  returns: VehicleReturn[];
  expenses: Expense[];
  auditLogs: AuditLog[];
  staffUsers: UserAccount[];
  settings: BusinessSettings;
  financialSummary: FinancialSummary | null;
  refreshFinancialSummary: () => Promise<void>;
}

const EMPTY_SETTINGS: BusinessSettings = {
  ...DEFAULT_BUSINESS_SETTINGS,
  updatedBy: '',
};

export function useRentalStore(securityUnlocked = false): RentalStoreState {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [returns, setReturns] = useState<VehicleReturn[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserAccount[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>(EMPTY_SETTINGS);
  const [financialSummary, setFinancialSummary] = useState<FinancialSummary | null>(null);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserAccount(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await syncUserAccount(user);
        setUserAccount(profile);
        if (profile.active && (profile.role === 'owner' || profile.permissions?.manageSettings)) {
          await ensureDefaultBusinessSettings(user.uid);
        }
      } catch (err) {
        console.error('Auth profile sync failed:', err);
        setDataError(err instanceof Error ? err.message : 'Unable to load user profile.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Subscribe to own user account updates if active status changes
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserAccount({ id: snap.id, ...(snap.data() as Omit<UserAccount, 'id'>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`),
    );
    return unsub;
  }, [authReady, firebaseUser]);

  const isActiveAuthorized = Boolean(
    authReady && firebaseUser && userAccount && userAccount.active && (userAccount.role === 'owner' || userAccount.role === 'staff'),
  );
  const canLoadBusinessData = Boolean(isActiveAuthorized && securityUnlocked);

  // Subscribe to operational Firestore collections only after security lock is verified
  useEffect(() => {
    if (!canLoadBusinessData || !userAccount) {
      setVehicles([]);
      setCustomers([]);
      setBookings([]);
      setPayments([]);
      setReturns([]);
      setExpenses([]);
      setAuditLogs([]);
      setStaffUsers([]);
      setFinancialSummary(null);
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    setDataError(null);

    const unsubscribers: (() => void)[] = [];

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'vehicles'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => {
          setVehicles(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Vehicle, 'id'>) })));
          setLoadingData(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'vehicles'),
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'customers'), orderBy('createdAt', 'desc')),
        (snap) => {
          setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers'),
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(300)),
        (snap) => {
          setBookings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Booking, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bookings'),
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(400)),
        (snap) => {
          setPayments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'payments'),
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'vehicle_returns'), orderBy('createdAt', 'desc'), limit(250)),
        (snap) => {
          setReturns(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VehicleReturn, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'vehicle_returns'),
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'expenses'), orderBy('createdAt', 'desc'), limit(300)),
        (snap) => {
          setExpenses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'expenses'),
      ),
    );

    unsubscribers.push(
      onSnapshot(
        doc(db, 'settings', 'business'),
        (snap) => {
          if (snap.exists()) {
            setSettings(snap.data() as BusinessSettings);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/business'),
      ),
    );

    if (userAccount.role === 'owner') {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(120)),
          (snap) => {
            setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs'),
        ),
      );

      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(50)),
          (snap) => {
            setStaffUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserAccount, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
        ),
      );
    }

    return () => {
      unsubscribers.forEach((u) => u());
    };
  }, [canLoadBusinessData, userAccount?.role]);

  const refreshFinancialSummary = useCallback(async () => {
    if (!canLoadBusinessData) return;
    try {
      const res = await authFetch('/api/reports/financial', {
        method: 'POST',
        body: JSON.stringify({ bookings, payments, expenses }),
      });
      if (res.ok) {
        const json = (await res.json()) as { summary: FinancialSummary };
        setFinancialSummary(json.summary);
      }
    } catch (err) {
      console.error('Failed to compute financial summary:', err);
    }
  }, [canLoadBusinessData, bookings, payments, expenses]);

  useEffect(() => {
    refreshFinancialSummary();
  }, [refreshFinancialSummary]);

  return {
    authReady,
    firebaseUser,
    userAccount,
    loadingData,
    dataError,
    vehicles,
    customers,
    bookings,
    payments,
    returns,
    expenses,
    auditLogs,
    staffUsers,
    settings,
    financialSummary,
    refreshFinancialSummary,
  };
}

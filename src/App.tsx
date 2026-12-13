import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BookingsView } from './components/BookingsView';
import { CarsView } from './components/CarsView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExcelView } from './components/ExcelView';
import { ExpensesView } from './components/ExpensesView';
import { PaymentsView } from './components/PaymentsView';
import { ReportsView } from './components/ReportsView';
import { ReturnsView } from './components/ReturnsView';
import { SecurityLockScreen } from './components/SecurityLockScreen';
import { SettingsView } from './components/SettingsView';
import { SidebarLayout, type NavSection } from './components/SidebarLayout';
import { VehicleFormModal } from './components/VehicleFormModal';
import { useRentalStore } from './hooks/useRentalStore';
import {
  authFetch,
  getSecurityUnlockToken,
  onSecurityLockRequired,
  setSecurityUnlockToken,
} from './lib/firebase';

const INACTIVITY_LOCK_MS = 5 * 60 * 1000; // 5 minutes

function MainApp() {
  const [securityUnlocked, setSecurityUnlocked] = useState(false);
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const store = useRentalStore(securityUnlocked);
  const [section, setSection] = useState<NavSection>('dashboard');
  const [newBookingSignal, setNewBookingSignal] = useState(0);
  const [addVehicleOpen, setAddVehicleOpen] = useState(false);
  const [vehicleSavedNotice, setVehicleSavedNotice] = useState<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  const lockSession = useCallback((reason?: string) => {
    const token = getSecurityUnlockToken();
    setSecurityUnlockToken(null);
    setSecurityUnlocked(false);
    setAddVehicleOpen(false);
    setVehicleSavedNotice(null);
    if (reason) setLockNotice(reason);
    if (token) {
      authFetch('/api/security/lock', {
        method: 'POST',
        headers: { 'X-Security-Token': token },
      }).catch(() => {
        // ignore network errors on background lock revocation
      });
    }
  }, []);

  // Reset security lock whenever user signs out
  useEffect(() => {
    if (!store.firebaseUser || !store.userAccount || !store.userAccount.active) {
      setSecurityUnlockToken(null);
      setSecurityUnlocked(false);
    }
  }, [store.firebaseUser, store.userAccount]);

  // Lock immediately if any backend route enforces SECURITY_LOCK_REQUIRED
  useEffect(() => {
    return onSecurityLockRequired((reason) => {
      setSecurityUnlocked(false);
      setAddVehicleOpen(false);
      setLockNotice(reason || 'Session locked. Please verify your Application Security Password.');
    });
  }, []);

  // 5-minute automatic inactivity lock + manual Ctrl/Cmd+Shift+L shortcut
  useEffect(() => {
    if (!securityUnlocked) return;

    lastActivityRef.current = Date.now();

    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        lockSession('Application locked manually.');
        return;
      }
      markActivity();
    };

    const checkInactivity = () => {
      if (Date.now() - lastActivityRef.current >= INACTIVITY_LOCK_MS) {
        lockSession('Locked automatically after 5 minutes of inactivity.');
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'touchstart',
      'scroll',
      'pointerdown',
    ];

    events.forEach((evt) => window.addEventListener(evt, markActivity, { passive: true }));
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', checkInactivity);

    const intervalId = window.setInterval(checkInactivity, 10000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, markActivity));
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', checkInactivity);
      window.clearInterval(intervalId);
    };
  }, [securityUnlocked, lockSession]);

  if (!store.authReady) {
    return (
      <div className="min-h-screen bg-[#070B16] flex items-center justify-center text-slate-300 text-sm">
        Initializing AL-MAKAH MOTORS workspace...
      </div>
    );
  }

  if (!store.firebaseUser || !store.userAccount || !store.userAccount.active) {
    return (
      <AuthScreen
        userEmail={store.firebaseUser?.email}
        userAccount={store.userAccount}
      />
    );
  }

  if (!securityUnlocked) {
    return (
      <SecurityLockScreen
        userEmail={store.userAccount.email}
        isOwner={store.userAccount.role === 'owner'}
        lockNotice={lockNotice}
        onUnlocked={(token) => {
          setSecurityUnlockToken(token);
          lastActivityRef.current = Date.now();
          setLockNotice(null);
          setSecurityUnlocked(true);
        }}
      />
    );
  }

  const handleOpenNewBooking = () => {
    setSection('bookings');
    setNewBookingSignal((n) => n + 1);
  };

  return (
    <>
      <SidebarLayout
        activeSection={section}
        onSelectSection={setSection}
        onOpenAddVehicle={() => setAddVehicleOpen(true)}
        onOpenNewBooking={handleOpenNewBooking}
        userAccount={store.userAccount}
        companyName={store.settings.companyName || 'AL-MAKAH MOTORS'}
      >
        {store.dataError && (
          <div className="mb-6 rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
            {store.dataError}
          </div>
        )}
        {vehicleSavedNotice && (
          <div className="mb-6 rounded-xl bg-emerald-950/50 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3">
            <span>{vehicleSavedNotice}</span>
            <button
              type="button"
              onClick={() => setVehicleSavedNotice(null)}
              className="text-emerald-300 hover:text-white cursor-pointer font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

      {section === 'dashboard' && (
        <DashboardView
          userAccount={store.userAccount}
          vehicles={store.vehicles}
          customers={store.customers}
          bookings={store.bookings}
          payments={store.payments}
          auditLogs={store.auditLogs}
          financialSummary={store.financialSummary}
          onNavigate={setSection}
          onOpenNewBooking={handleOpenNewBooking}
        />
      )}

      {section === 'cars' && (
        <CarsView
          userAccount={store.userAccount}
          vehicles={store.vehicles}
          bookings={store.bookings}
          expenses={store.expenses}
          onOpenExcelImport={() => setSection('excel')}
        />
      )}

      {section === 'customers' && (
        <CustomersView
          userAccount={store.userAccount}
          customers={store.customers}
          bookings={store.bookings}
          payments={store.payments}
        />
      )}

      {section === 'bookings' && (
        <BookingsView
          userAccount={store.userAccount}
          vehicles={store.vehicles}
          customers={store.customers}
          bookings={store.bookings}
          payments={store.payments}
          settings={store.settings}
          openCreateSignal={newBookingSignal}
        />
      )}

      {section === 'payments' && (
        <PaymentsView
          userAccount={store.userAccount}
          bookings={store.bookings}
          payments={store.payments}
          settings={store.settings}
        />
      )}

      {section === 'returns' && (
        <ReturnsView
          userAccount={store.userAccount}
          bookings={store.bookings}
          returns={store.returns}
          settings={store.settings}
        />
      )}

      {section === 'expenses' && (
        <ExpensesView
          userAccount={store.userAccount}
          expenses={store.expenses}
          vehicles={store.vehicles}
        />
      )}

      {section === 'excel' && (
        <ExcelView
          userAccount={store.userAccount}
          vehicles={store.vehicles}
          customers={store.customers}
          bookings={store.bookings}
          payments={store.payments}
          expenses={store.expenses}
        />
      )}

      {section === 'reports' && (
        <ReportsView
          bookings={store.bookings}
          payments={store.payments}
          expenses={store.expenses}
          customers={store.customers}
          settings={store.settings}
          financialSummary={store.financialSummary}
        />
      )}

      {section === 'settings' && (
        <SettingsView
          userAccount={store.userAccount}
          settings={store.settings}
          staffUsers={store.staffUsers}
          auditLogs={store.auditLogs}
          backupData={{
            vehicles: store.vehicles,
            customers: store.customers,
            bookings: store.bookings,
            payments: store.payments,
            returns: store.returns,
            expenses: store.expenses,
          }}
        />
      )}
      </SidebarLayout>

      <VehicleFormModal
        open={addVehicleOpen}
        onClose={() => setAddVehicleOpen(false)}
        userAccount={store.userAccount}
        vehicles={store.vehicles}
        bookings={store.bookings}
        onSaved={(msg) => setVehicleSavedNotice(msg)}
      />

      <button
        type="button"
        onClick={() => lockSession('Application locked manually.')}
        title="Lock Application (Ctrl+Shift+L)"
        className="fixed bottom-5 right-5 z-40 no-print inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 hover:text-white shadow-lg backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
      >
        <Lock className="w-3.5 h-3.5 text-blue-400 shrink-0" />
        <span>Lock App</span>
      </button>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  CalendarPlus,
  CarFront,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  RotateCcw,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatDateTime,
  formatPKR,
  getBookingStatusTextClass,
  getVehicleStatusTextClass,
} from '../lib/formatters';
import { getUpcomingReservationReminders } from '../lib/reservationReminders';
import type {
  AuditLog,
  Booking,
  Customer,
  FinancialSummary,
  Payment,
  UserAccount,
  Vehicle,
} from '../types/domain';
import type { NavSection } from './SidebarLayout';

interface Props {
  userAccount: UserAccount;
  vehicles: Vehicle[];
  customers: Customer[];
  bookings: Booking[];
  payments: Payment[];
  auditLogs: AuditLog[];
  financialSummary: FinancialSummary | null;
  onNavigate: (section: NavSection) => void;
  onOpenNewBooking: () => void;
}

const FLEET_CHART_COLORS = ['#34D399', '#38BDF8', '#A78BFA', '#FBBF24'];

export function DashboardView({
  userAccount,
  vehicles,
  customers,
  bookings,
  payments,
  auditLogs,
  financialSummary,
  onNavigate,
  onOpenNewBooking,
}: Props) {
  const [chartWindow, setChartWindow] = useState<'monthly' | 'daily'>('monthly');
  const [reminderNow, setReminderNow] = useState<Date>(() => new Date());
  const [revenueRevealed, setRevenueRevealed] = useState(false);
  const [revenueUnlockOpen, setRevenueUnlockOpen] = useState(false);
  const [securityPassword, setSecurityPassword] = useState('');
  const [showSecurityPassword, setShowSecurityPassword] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setReminderNow(new Date());
    }, 60000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!financialSummary) {
      setRevenueRevealed(false);
      setRevenueUnlockOpen(false);
      setSecurityPassword('');
      setShowSecurityPassword(false);
      setVerifyError(null);
    }
  }, [financialSummary]);

  useEffect(() => {
    if (!revenueUnlockOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !verifyBusy) {
        setRevenueUnlockOpen(false);
        setSecurityPassword('');
        setShowSecurityPassword(false);
        setVerifyError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [revenueUnlockOpen, verifyBusy]);

  const closeRevenueUnlockModal = () => {
    if (verifyBusy) return;
    setRevenueUnlockOpen(false);
    setSecurityPassword('');
    setShowSecurityPassword(false);
    setVerifyError(null);
  };

  const handleToggleRevenueVisibility = () => {
    if (revenueRevealed) {
      setRevenueRevealed(false);
      return;
    }
    setSecurityPassword('');
    setShowSecurityPassword(false);
    setVerifyError(null);
    setRevenueUnlockOpen(true);
  };

  const handleVerifyRevenuePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyBusy || !securityPassword) return;
    setVerifyBusy(true);
    setVerifyError(null);
    try {
      const res = await authFetch('/api/security/verify', {
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify({ password: securityPassword }),
      });
      const json = (await res.json()) as { unlockToken?: string; error?: string };
      if (!res.ok || !json.unlockToken) {
        throw new Error(json.error || 'Invalid Application Security Password.');
      }
      setSecurityPassword('');
      setShowSecurityPassword(false);
      setVerifyError(null);
      setRevenueRevealed(true);
      setRevenueUnlockOpen(false);
    } catch (err) {
      setRevenueRevealed(false);
      setVerifyError(
        err instanceof Error ? err.message : 'Unable to verify Application Security Password.',
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  const upcomingReservationReminders = useMemo(() => {
    if (userAccount.role !== 'owner') return [];
    return getUpcomingReservationReminders(bookings, reminderNow);
  }, [bookings, reminderNow, userAccount.role]);

  const activeFleet = useMemo(() => vehicles.filter((v) => !v.isArchived), [vehicles]);

  const fleetCounts = useMemo(() => {
    const total = activeFleet.length;
    const available = activeFleet.filter((v) => v.status === 'Available').length;
    const rented = activeFleet.filter((v) => v.status === 'Currently Rented').length;
    const reserved = activeFleet.filter((v) => v.status === 'Reserved').length;
    const maintenance = activeFleet.filter((v) => v.status === 'Under Maintenance').length;
    return { total, available, rented, reserved, maintenance };
  }, [activeFleet]);

  const bookingStats = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const nonCancelled = bookings.filter((b) => b.status !== 'Cancelled');

    const todaysBookings = nonCancelled.filter((b) => (b.startDateTime || '').slice(0, 10) === todayStr);
    const activeRentals = nonCancelled.filter((b) => b.status === 'Active');
    const upcomingBookings = nonCancelled.filter(
      (b) => b.status === 'Reserved' && new Date(b.startDateTime) >= now,
    );
    const expectedReturns = nonCancelled.filter(
      (b) => (b.status === 'Active' || b.status === 'Reserved') && (b.expectedReturnDateTime || '').slice(0, 10) === todayStr,
    );
    const overdueReturns = nonCancelled.filter(
      (b) => b.status === 'Active' && new Date(b.expectedReturnDateTime) < now,
    );

    return {
      todaysCount: todaysBookings.length,
      activeCount: activeRentals.length,
      upcomingCount: upcomingBookings.length,
      expectedReturnsCount: expectedReturns.length,
      overdueList: overdueReturns,
      upcomingReturnsList: nonCancelled
        .filter((b) => b.status === 'Active')
        .sort((a, b) => new Date(a.expectedReturnDateTime).getTime() - new Date(b.expectedReturnDateTime).getTime())
        .slice(0, 5),
    };
  }, [bookings]);

  const fleetPieData = useMemo(
    () => [
      { name: 'Available', value: fleetCounts.available },
      { name: 'Currently Rented', value: fleetCounts.rented },
      { name: 'Reserved', value: fleetCounts.reserved },
      { name: 'Maintenance', value: fleetCounts.maintenance },
    ],
    [fleetCounts],
  );

  const fin = financialSummary || {
    totalRevenue: 0,
    todaysRevenue: 0,
    monthlyRevenue: 0,
    totalCashCollected: 0,
    todaysCashCollected: 0,
    monthlyCashCollected: 0,
    totalAdvancePayments: 0,
    outstandingReceivables: 0,
    totalExpenses: 0,
    monthlyExpenses: 0,
    netProfitLoss: 0,
    cashNetFlow: 0,
    monthlySeries: [],
    dailySeries: [],
    expenseByCategory: [],
    paymentMethodBreakdown: [],
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-8"
    >
      {/* Welcome & Quick Actions */}
      <section className="glass-elevated rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-400">AL-MAKAH MOTORS · Owner Control Center</p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Welcome back, {userAccount.displayName}
          </h2>
          <p className="text-sm text-slate-400">
            Live fleet availability, PKR collections, active dispatches, and return deadlines from your database.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenNewBooking}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <CalendarPlus className="w-4 h-4" />
            New Booking
          </button>
          <button
            type="button"
            onClick={() => onNavigate('returns')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Process Return
          </button>
          <button
            type="button"
            onClick={() => onNavigate('cars')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <CarFront className="w-4 h-4" />
            Manage Fleet
          </button>
          <button
            type="button"
            onClick={() => onNavigate('excel')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel Import
          </button>
        </div>
      </section>

      {/* Financial & Operational Alerts */}
      {(upcomingReservationReminders.length > 0 || bookingStats.overdueList.length > 0 || fin.outstandingReceivables > 0) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {upcomingReservationReminders.map((rem) => (
            <div
              key={rem.reminderRef}
              className="rounded-2xl bg-violet-950/35 border border-violet-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <CalendarClock className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-violet-100">{rem.title}</p>
                  <p className="text-xs text-violet-200/90 leading-relaxed">{rem.message}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-violet-300/85 pt-0.5">
                    <span>
                      Vehicle: <strong className="text-violet-100">{rem.vehicleName}</strong>{' '}
                      <span className="font-mono-nums">({rem.vehicleRegistration})</span>
                    </span>
                    <span>
                      Customer: <strong className="text-violet-100">{rem.customerName}</strong> ·{' '}
                      <span className="font-mono-nums">{rem.customerPhone}</span>
                    </span>
                    <span className="font-mono-nums">
                      Pickup: {rem.pickupFullDateLabel} at {rem.pickupTimeLabel}
                    </span>
                    <span className="font-mono-nums">{rem.advancePaymentStatus}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('bookings')}
                className="px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
              >
                View Bookings
              </button>
            </div>
          ))}

          {bookingStats.overdueList.length > 0 && (
            <div className="rounded-2xl bg-rose-950/35 border border-rose-500/35 p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-rose-200">
                    {bookingStats.overdueList.length} Overdue Vehicle Return{bookingStats.overdueList.length > 1 ? 's' : ''}
                  </p>
                  <p className="text-xs text-rose-300/80 mt-0.5">
                    {bookingStats.overdueList.map((b) => `${b.vehicleRegistration} (${b.customerName})`).slice(0, 2).join(', ')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('returns')}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Inspect Returns
              </button>
            </div>
          )}

          {fin.outstandingReceivables > 0 && (
            <div className="rounded-2xl bg-amber-950/30 border border-amber-500/30 p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <CreditCard className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-amber-200">
                    Outstanding Receivables: <span className="font-mono-nums">{formatPKR(fin.outstandingReceivables)}</span>
                  </p>
                  <p className="text-xs text-amber-300/80 mt-0.5">
                    Pending customer balances across active and completed bookings.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Collect Payment
              </button>
            </div>
          )}
        </section>
      )}

      {/* Business Overview & Fleet Availability */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-white">Fleet &amp; Booking Overview</h3>
          <span className="text-xs text-slate-400">Live database counts</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {[
            { label: 'Total Registered Cars', value: fleetCounts.total, tone: 'text-white' },
            { label: 'Available Cars', value: fleetCounts.available, tone: 'text-emerald-400' },
            { label: 'Currently Rented', value: fleetCounts.rented, tone: 'text-sky-400' },
            { label: 'Reserved Cars', value: fleetCounts.reserved, tone: 'text-violet-400' },
            { label: 'Under Maintenance', value: fleetCounts.maintenance, tone: 'text-amber-400' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl bg-[#0D1426] border border-slate-800/90 p-4 space-y-1.5"
            >
              <p className="text-xs text-slate-400">{item.label}</p>
              <p className={`font-mono-nums text-2xl font-semibold ${item.tone}`}>{item.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
          {[
            { label: "Today's Bookings", value: bookingStats.todaysCount, tone: 'text-white' },
            { label: 'Active Rentals', value: bookingStats.activeCount, tone: 'text-sky-400' },
            { label: 'Upcoming Bookings', value: bookingStats.upcomingCount, tone: 'text-violet-400' },
            { label: 'Expected Returns Today', value: bookingStats.expectedReturnsCount, tone: 'text-amber-400' },
            { label: 'Overdue Returns', value: bookingStats.overdueList.length, tone: 'text-rose-400' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl bg-[#0B1120] border border-slate-800/70 p-4 space-y-1"
            >
              <p className="text-xs text-slate-400">{item.label}</p>
              <p className={`font-mono-nums text-xl font-semibold ${item.tone}`}>{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Financial Overview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-white">Financial Overview (PKR)</h3>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
          >
            Full Financial Reports <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-400">Total Billed Revenue</p>
              <button
                type="button"
                onClick={handleToggleRevenueVisibility}
                aria-label={revenueRevealed ? 'Hide Total Billed Revenue' : 'Unlock Total Billed Revenue'}
                title={revenueRevealed ? 'Hide revenue' : 'Unlock revenue'}
                className="p-1 -m-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                {revenueRevealed ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              </button>
            </div>
            <p className="font-mono-nums text-2xl font-semibold text-white">
              {revenueRevealed ? formatPKR(fin.totalRevenue) : 'PKR •••••••'}
            </p>
            <p className="text-xs text-slate-400">
              Today:{' '}
              <span className="font-mono-nums text-slate-200">
                {revenueRevealed ? formatPKR(fin.todaysRevenue) : 'PKR •••••••'}
              </span>
            </p>
          </div>

          <div className="rounded-xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-1.5">
            <p className="text-xs text-slate-400">Monthly Revenue &amp; Advances</p>
            <p className="font-mono-nums text-2xl font-semibold text-sky-400">{formatPKR(fin.monthlyRevenue)}</p>
            <p className="text-xs text-slate-400">
              Total Advances: <span className="font-mono-nums text-slate-200">{formatPKR(fin.totalAdvancePayments)}</span>
            </p>
          </div>

          <div className="rounded-xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-1.5">
            <p className="text-xs text-slate-400">Outstanding Customer Balances</p>
            <p className="font-mono-nums text-2xl font-semibold text-amber-400">{formatPKR(fin.outstandingReceivables)}</p>
            <p className="text-xs text-slate-400">
              Cash Collected: <span className="font-mono-nums text-slate-200">{formatPKR(fin.totalCashCollected)}</span>
            </p>
          </div>

          <div className="rounded-xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-1.5">
            <p className="text-xs text-slate-400">Net Profit / Loss</p>
            <p
              className={`font-mono-nums text-2xl font-semibold ${
                fin.netProfitLoss >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatPKR(fin.netProfitLoss)}
            </p>
            <p className="text-xs text-slate-400">
              Expenses: <span className="font-mono-nums text-slate-200">{formatPKR(fin.totalExpenses)}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Analytics Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Revenue, Collections &amp; Expenses</h3>
              <p className="text-xs text-slate-400">Calculated by backend financial engine (PKR)</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setChartWindow('monthly')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  chartWindow === 'monthly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                6 Months
              </button>
              <button
                type="button"
                onClick={() => setChartWindow('daily')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  chartWindow === 'daily' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                14 Days
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={
                  chartWindow === 'monthly'
                    ? fin.monthlySeries.map((m) => ({
                        label: m.month,
                        revenue: m.revenue,
                        collected: m.collected,
                        expenses: m.expenses,
                      }))
                    : fin.dailySeries.map((d) => ({
                        label: d.date,
                        revenue: d.revenue,
                        collected: d.collected,
                        expenses: d.expenses,
                      }))
                }
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A855F7" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#A855F7" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(value) => formatPKR(Number(value) || 0)}
                />
                <Area type="monotone" dataKey="revenue" name="Billed Revenue" stroke="#3B82F6" fill="url(#revGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="collected" name="Cash Collected" stroke="#34D399" fillOpacity={0} strokeWidth={2} />
                <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#A855F7" fill="url(#expGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-4 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Fleet Utilization</h3>
            <p className="text-xs text-slate-400">Real-time status breakdown</p>
          </div>

          <div className="h-48 w-full">
            {fleetCounts.total === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No vehicles registered yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={fleetPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {fleetPieData.map((entry, idx) => (
                      <Cell key={entry.name} fill={FLEET_CHART_COLORS[idx % FLEET_CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-800/80">
            {fleetPieData.map((item, idx) => (
              <div key={item.name} className="flex items-center justify-between gap-2">
                <span className="text-slate-300 truncate" style={{ color: FLEET_CHART_COLORS[idx] }}>
                  {item.name}
                </span>
                <span className="font-mono-nums text-white font-semibold">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Monthly Bookings Bar Chart & Upcoming Returns */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Monthly Bookings Volume</h3>
            <p className="text-xs text-slate-400">Confirmed rentals per month</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fin.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="month" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="bookings" name="Bookings" fill="#6366F1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Upcoming &amp; Active Returns</h3>
              <p className="text-xs text-slate-400">Vehicles currently out on road</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('returns')}
              className="text-xs text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
            >
              Open Return Desk
            </button>
          </div>

          {bookingStats.upcomingReturnsList.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No active rentals awaiting return.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Booking</th>
                    <th className="py-2.5 px-3 font-medium">Vehicle</th>
                    <th className="py-2.5 px-3 font-medium">Customer</th>
                    <th className="py-2.5 px-3 font-medium">Expected Return</th>
                    <th className="py-2.5 pl-3 text-right font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {bookingStats.upcomingReturnsList.map((b) => {
                    const overdue = new Date(b.expectedReturnDateTime) < new Date();
                    return (
                      <tr key={b.id} className="hover:bg-slate-900/60">
                        <td className="py-2.5 pr-3 font-mono-nums text-slate-200">{b.bookingCode}</td>
                        <td className="py-2.5 px-3 text-slate-200">
                          {b.vehicleName} · <span className="text-slate-400">{b.vehicleRegistration}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{b.customerName}</td>
                        <td className={`py-2.5 px-3 font-mono-nums ${overdue ? 'text-rose-400' : 'text-slate-300'}`}>
                          {formatDateTime(b.expectedReturnDateTime)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono-nums text-amber-400">
                          {formatPKR(b.remainingBalance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Recent Activities Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Latest Bookings */}
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">Latest Bookings</h3>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              View All
            </button>
          </div>
          {bookings.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No bookings recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {bookings.slice(0, 5).map((b) => (
                <div key={b.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-200 font-medium truncate">
                      {b.bookingCode} · {b.customerName}
                    </p>
                    <p className="text-slate-400 truncate">
                      {b.vehicleName} ({b.vehicleRegistration}) · {formatDateTime(b.startDateTime)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-nums text-white font-medium">{formatPKR(b.totalCharges)}</p>
                    <p className={getBookingStatusTextClass(b.status)}>{b.status}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Payments */}
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">Recent Payments</h3>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              Payment Ledger
            </button>
          </div>
          {payments.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {payments.slice(0, 5).map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-200 font-medium truncate">
                      {p.receiptCode} · {p.customerName}
                    </p>
                    <p className="text-slate-400 truncate">
                      {p.bookingCode} · {p.paymentMethod} · {p.paymentType}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-nums text-emerald-400 font-semibold">{formatPKR(p.amount)}</p>
                    <p className="text-slate-400">{formatDateTime(p.paidAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Newly Registered Customers */}
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">Newly Registered Customers</h3>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              Customer Directory
            </button>
          </div>
          {customers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No customers registered yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {customers.slice(0, 5).map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-200 font-medium truncate">{c.fullName}</p>
                    <p className="text-slate-400 font-mono-nums truncate">
                      CNIC: {c.cnic} · {c.phone}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-nums text-slate-200">{c.totalBookings} booking(s)</p>
                    <p className="font-mono-nums text-amber-400">
                      {c.outstandingBalance > 0 ? `Due ${formatPKR(c.outstandingBalance)}` : 'Settled'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Vehicle Status & Audit Activity */}
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">Fleet Status &amp; Recent Changes</h3>
            <button
              type="button"
              onClick={() => onNavigate('cars')}
              className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              View Fleet
            </button>
          </div>
          {auditLogs.length > 0 ? (
            <div className="divide-y divide-slate-800/70">
              {auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                  <p className="text-slate-200">{log.summary}</p>
                  <p className="text-slate-400">
                    {log.action} · {log.actorEmail}
                  </p>
                </div>
              ))}
            </div>
          ) : activeFleet.length > 0 ? (
            <div className="divide-y divide-slate-800/70">
              {activeFleet.slice(0, 5).map((v) => (
                <div key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-200 font-medium truncate">{v.name}</p>
                    <p className="text-slate-400 truncate">
                      {v.registrationNumber} · {formatPKR(v.dailyRate)}/day
                    </p>
                  </div>
                  <span className={`font-medium shrink-0 ${getVehicleStatusTextClass(v.status)}`}>{v.status}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-6 text-center">No recent fleet activity.</p>
          )}
        </div>
      </section>

      {revenueUnlockOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={closeRevenueUnlockModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revenue-unlock-title"
            className="w-full max-w-md glass-elevated rounded-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h3 id="revenue-unlock-title" className="font-display text-lg font-semibold text-white">
                    Secure Financial Access
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Enter your Application Security Password to view confidential financial information.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeRevenueUnlockModal}
                disabled={verifyBusy}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {verifyError && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                {verifyError}
              </div>
            )}

            <form onSubmit={handleVerifyRevenuePassword} className="space-y-4">
              <div>
                <label
                  htmlFor="revenue-security-password"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Application Security Password
                </label>
                <div className="relative">
                  <input
                    id="revenue-security-password"
                    type={showSecurityPassword ? 'text' : 'password'}
                    required
                    autoFocus
                    maxLength={128}
                    autoComplete="off"
                    value={securityPassword}
                    onChange={(e) => setSecurityPassword(e.target.value)}
                    placeholder="Enter security password"
                    className="w-full pl-3.5 pr-11 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecurityPassword((v) => !v)}
                    aria-label={showSecurityPassword ? 'Hide security password' : 'Show security password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showSecurityPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeRevenueUnlockModal}
                  disabled={verifyBusy}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs sm:text-sm font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifyBusy || !securityPassword}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-lg shadow-blue-600/20"
                >
                  <Lock className="w-4 h-4" />
                  {verifyBusy ? 'Verifying...' : 'Unlock Revenue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </motion.div>
  );
}
